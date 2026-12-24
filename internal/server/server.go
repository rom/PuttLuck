// Package server serves the PuttLuck web client and its JSON API.
package server

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/rom/puttluck/internal/config"
	"github.com/rom/puttluck/internal/game"
	"github.com/rom/puttluck/internal/store"
)

// Version is set at build time.
var Version = "dev"

// Server is the HTTP application.
type Server struct {
	cfg     config.Config
	log     *slog.Logger
	static  fs.FS
	store   *store.Store
	rounds  *rounds
	cat     *game.Catalog
	limiter *limiter
	proxies []netip.Prefix
	csp     string
	mux     *http.ServeMux
	now     func() time.Time
}

// New builds the server.
func New(cfg config.Config, static fs.FS, st *store.Store, log *slog.Logger) (*Server, error) {
	proxies, err := cfg.ProxyPrefixes()
	if err != nil {
		return nil, err
	}
	cat, err := game.LoadCatalog(static)
	if err != nil {
		return nil, err
	}
	s := &Server{cfg: cfg, log: log, static: static, store: st, proxies: proxies,
		cat: cat, rounds: newRounds(cfg.MaxRounds, cfg.MaxRoundsIP, cfg.RoundTTL.Duration),
		limiter: newLimiter(cfg.RateLimit, cfg.RateLimit*4), now: time.Now}
	fa := strings.TrimSpace(cfg.FrameAncestors)
	if fa == "" {
		fa = "'none'"
	}
	s.csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; " +
		"font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; " +
		"form-action 'self'; frame-ancestors " + fa
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		io.WriteString(w, "ok\n")
	})
	mux.HandleFunc("GET /api/info", s.api(s.handleInfo))
	mux.HandleFunc("GET /api/scores", s.api(s.handleScores))
	mux.HandleFunc("POST /api/scores", s.api(s.handleSubmit))
	mux.HandleFunc("POST /api/rounds", s.api(s.handleCreate))
	mux.HandleFunc("POST /api/rounds/{id}/holes", s.api(s.handleHole))
	mux.HandleFunc("GET /api/courses", s.api(s.handleCourses))
	mux.HandleFunc("GET /api/courses/{id}", s.api(s.handleCourse))
	mux.HandleFunc("POST /api/courses", s.api(s.handleSaveCourse))
	mux.HandleFunc("POST /api/courses/{id}/delete", s.api(s.handleDeleteCourse))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeErr(w, http.StatusNotFound, "no such API")
	})
	mux.HandleFunc("/", s.handleStatic)
	s.mux = mux
	return s, nil
}

// Handler returns the root handler with the security middleware.
func (s *Server) Handler() http.Handler {
	return s.securityHeaders(s.mux)
}

// Janitor drops idle rounds until stop is closed.
func (s *Server) Janitor(stop <-chan struct{}) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
			s.rounds.sweep()
			s.limiter.sweep()
		}
	}
}

// Shutdown is called once the listeners are closed. Scores and courses are
// saved when they arrive, so there is nothing to flush.
func (s *Server) Shutdown() {
	s.log.Info("rounds dropped at shutdown", "count", s.rounds.count())
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", s.csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self), gamepad=(self), autoplay=(self)")
		if s.cfg.TLS() {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// clientIP returns the address of the client, honouring X-Forwarded-For
// only from trusted proxies.
func (s *Server) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	addr = addr.Unmap()
	trusted := func(a netip.Addr) bool {
		for _, p := range s.proxies {
			if p.Contains(a) {
				return true
			}
		}
		return false
	}
	if !trusted(addr) {
		return addr.String()
	}
	// walk X-Forwarded-For from the right, skipping trusted proxies
	parts := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(parts) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(parts[i]))
		if err != nil {
			break
		}
		a = a.Unmap()
		if !trusted(a) {
			return a.String()
		}
		addr = a
	}
	return addr.String()
}

type apiFunc func(w http.ResponseWriter, r *http.Request) (any, error)

type httpError struct {
	code int
	msg  string
}

func (e *httpError) Error() string { return e.msg }

func badRequest(format string, a ...any) error {
	return &httpError{http.StatusBadRequest, fmt.Sprintf(format, a...)}
}

// api wraps a JSON handler with rate limiting, CSRF checks and errors.
func (s *Server) api(fn apiFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		ip := s.clientIP(r)
		if !s.limiter.allow(ip) {
			w.Header().Set("Retry-After", "1")
			writeErr(w, http.StatusTooManyRequests, "slow down")
			return
		}
		if r.Method == http.MethodPost {
			ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if ct != "application/json" {
				writeErr(w, http.StatusUnsupportedMediaType, "JSON expected")
				return
			}
			if !sameOrigin(r) {
				writeErr(w, http.StatusForbidden, "cross-origin request refused")
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		}
		v, err := fn(w, r)
		if err != nil {
			var he *httpError
			switch {
			case errors.As(err, &he):
				writeErr(w, he.code, he.msg)
			case errors.Is(err, errTooMany):
				writeErr(w, http.StatusServiceUnavailable, err.Error())
			default:
				s.log.Error("api", "path", r.URL.Path, "err", err)
				writeErr(w, http.StatusInternalServerError, "internal error")
			}
			return
		}
		writeJSON(w, http.StatusOK, v)
	}
}

// sameOrigin rejects browser requests sent from other sites.
func sameOrigin(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
		return false
	}
	o := r.Header.Get("Origin")
	if o == "" || o == "null" {
		return o == ""
	}
	i := strings.Index(o, "://")
	return i >= 0 && strings.EqualFold(o[i+3:], r.Host)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	_ = enc.Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, code, map[string]string{"error": msg})
}

func decode(r *http.Request, v any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return badRequest("bad request: %v", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// static files

func (s *Server) handleStatic(w http.ResponseWriter, r *http.Request) {
	p := path.Clean("/" + r.URL.Path)
	if p == "/" {
		p = "/index.html"
	}
	name := strings.TrimPrefix(p, "/")
	st, err := fs.Stat(s.static, name)
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	b, err := fs.ReadFile(s.static, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	ext := path.Ext(name)
	ct := mime.TypeByExtension(ext)
	switch ext {
	case ".js":
		ct = "text/javascript; charset=utf-8"
	case ".webmanifest":
		ct = "application/manifest+json"
	case ".woff2":
		ct = "font/woff2"
	case ".svg":
		ct = "image/svg+xml"
	case ".html":
		ct = "text/html; charset=utf-8"
	case ".css":
		ct = "text/css; charset=utf-8"
	}
	if ct == "" {
		ct = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ct)
	if strings.HasPrefix(name, "fonts/") || strings.HasPrefix(name, "img/") {
		w.Header().Set("Cache-Control", "public, max-age=604800")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	etag := fmt.Sprintf("\"%x-%x\"", len(b), fnv(b))
	w.Header().Set("ETag", etag)
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(b)))
	if r.Method == http.MethodHead {
		return
	}
	_, _ = w.Write(b)
}

func fnv(b []byte) uint64 {
	h := uint64(14695981039346656037)
	for _, c := range b {
		h ^= uint64(c)
		h *= 1099511628211
	}
	return h
}

// ---------------------------------------------------------------------------
// API

func (s *Server) handleInfo(w http.ResponseWriter, r *http.Request) (any, error) {
	c := s.cfg
	return map[string]any{
		"title": c.Title, "version": Version, "exitUrl": c.ExitURL, "topN": c.TopN,
		"courseSharing": c.CourseSharing, "demoIdleSeconds": c.DemoIdleSeconds, "kiosk": c.Kiosk,
		"defaults": map[string]any{
			"lang": c.DefaultLanguage, "rules": c.DefaultRules, "world": c.DefaultWorld, "difficulty": c.DefaultDifficulty,
			"view": c.DefaultView, "quality": c.DefaultQuality, "theme": c.DefaultTheme,
		},
		"holes": len(s.cat.Order),
	}, nil
}

func (s *Server) handleScores(w http.ResponseWriter, r *http.Request) (any, error) {
	d := r.URL.Query().Get("difficulty")
	if d == "" {
		d = "all"
	}
	if _, err := game.FindDifficulty(d); err != nil && d != "all" {
		return nil, badRequest("unknown difficulty")
	}
	n := s.cfg.TopN
	if v, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && v > 0 && v <= s.cfg.MaxScores {
		n = v
	}
	return map[string]any{"difficulty": d, "entries": s.store.Top(d, n)}, nil
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) (any, error) {
	var su game.Setup
	if err := decode(r, &su); err != nil {
		return nil, err
	}
	for i := range su.Players {
		name, err := store.CleanName(su.Players[i].Name)
		if err != nil {
			return nil, badRequest("%s", err.Error())
		}
		su.Players[i].Name = name
	}
	rd, err := game.NewRound(su, s.cat, s.now())
	if err != nil {
		return nil, badRequest("%s", err.Error())
	}
	id, err := s.rounds.add(rd, s.clientIP(r))
	if err != nil {
		return nil, err
	}
	s.log.Info("round started", "rules", su.Rules, "difficulty", su.Difficulty, "holes", len(su.Holes), "players", len(su.Players))
	return map[string]any{"id": id}, nil
}

func (s *Server) lookup(r *http.Request, id string) (*liveRound, error) {
	lr := s.rounds.get(id)
	if lr == nil || lr.owner != s.clientIP(r) {
		return nil, &httpError{http.StatusNotFound, "this round has ended or expired"}
	}
	return lr, nil
}

func (s *Server) handleHole(w http.ResponseWriter, r *http.Request) (any, error) {
	var rep game.HoleReport
	if err := decode(r, &rep); err != nil {
		return nil, err
	}
	lr, err := s.lookup(r, r.PathValue("id"))
	if err != nil {
		return nil, err
	}
	lr.mu.Lock()
	defer lr.mu.Unlock()
	err = lr.r.AddHole(rep, s.now(), time.Duration(s.cfg.MinStrokeSeconds*float64(time.Second)))
	switch {
	case errors.Is(err, game.ErrOver):
		return nil, &httpError{http.StatusConflict, err.Error()}
	case err != nil:
		s.log.Warn("hole report rejected", "ip", s.clientIP(r), "err", err)
		return nil, &httpError{http.StatusUnprocessableEntity, err.Error()}
	}
	scores := make([]int64, len(lr.r.Lines))
	for i, l := range lr.r.Lines {
		scores[i] = l.Score
	}
	return map[string]any{"played": lr.r.Played, "over": lr.r.Over(), "scores": scores}, nil
}

// handleSubmit puts the people of a finished round on the top list (not the
// computer players). The arcade launcher watches POSTs to this path to learn
// that a round ended. The client's "name", "score" and "difficulty" are only
// for the launcher: the server uses its own totals.
func (s *Server) handleSubmit(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		Round      string `json:"round"`
		Name       string `json:"name"`
		Score      int64  `json:"score"`
		Difficulty string `json:"difficulty"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	lr, err := s.lookup(r, req.Round)
	if err != nil {
		return nil, err
	}
	lr.mu.Lock()
	defer lr.mu.Unlock()
	rd := lr.r
	if lr.submitted {
		return nil, &httpError{http.StatusConflict, "this score was already submitted"}
	}
	// "Last putter standing" can end early, so any finished hole will do.
	if rd.Played == 0 || (!rd.Over() && rd.Setup.Rules != "survivor") {
		return nil, &httpError{http.StatusConflict, "the round is not over"}
	}
	lr.submitted = true
	type place struct {
		Player int   `json:"player"`
		Score  int64 `json:"score"`
		Rank   int   `json:"rank"`
	}
	out := []place{}
	for i, p := range rd.Setup.Players {
		l := rd.Lines[i]
		if p.CPU || l.Holes == 0 {
			continue
		}
		pl := place{Player: i, Score: l.Score}
		if l.Score > 0 {
			pl.Rank, err = s.store.Add(store.Entry{Name: p.Name, Score: l.Score, Date: s.now().UTC(), Difficulty: rd.Setup.Difficulty,
				Rules: rd.Setup.Rules, Character: p.Character, Holes: l.Holes, Strokes: l.Strokes, ToPar: l.Strokes - l.Par,
				Aces: l.Aces, Players: len(rd.Setup.Players)})
			if err != nil {
				return nil, err
			}
		}
		out = append(out, pl)
	}
	s.log.Info("round finished", "holes", rd.Played, "players", len(out))
	return map[string]any{"places": out}, nil
}

// ---------------------------------------------------------------------------
// shared courses

func ownerHash(secret string) string {
	h := sha256.Sum256([]byte("puttluck-course:" + secret))
	return hex.EncodeToString(h[:])
}

func (s *Server) sharing() error {
	if !s.cfg.CourseSharing {
		return &httpError{http.StatusForbidden, "course sharing is switched off on this server"}
	}
	return nil
}

func (s *Server) handleCourses(w http.ResponseWriter, r *http.Request) (any, error) {
	type item struct {
		ID     string    `json:"id"`
		Name   string    `json:"name"`
		Author string    `json:"author"`
		Theme  string    `json:"theme"`
		Par    int       `json:"par"`
		Date   time.Time `json:"date"`
	}
	list := []item{}
	if s.cfg.CourseSharing {
		for _, c := range s.store.Courses() {
			list = append(list, item{c.ID, c.Course.Name, c.Author, c.Course.Theme, c.Course.Par, c.Date})
		}
	}
	return map[string]any{"courses": list}, nil
}

func (s *Server) handleCourse(w http.ResponseWriter, r *http.Request) (any, error) {
	if err := s.sharing(); err != nil {
		return nil, err
	}
	for _, c := range s.store.Courses() {
		if c.ID == r.PathValue("id") {
			return map[string]any{"id": c.ID, "author": c.Author, "course": c.Course}, nil
		}
	}
	return nil, &httpError{http.StatusNotFound, store.ErrNotFound.Error()}
}

func courseErr(err error) error {
	switch {
	case errors.Is(err, store.ErrFull):
		return &httpError{http.StatusInsufficientStorage, err.Error()}
	case errors.Is(err, store.ErrNotFound):
		return &httpError{http.StatusNotFound, err.Error()}
	case errors.Is(err, store.ErrNotYours):
		return &httpError{http.StatusForbidden, err.Error()}
	}
	return err
}

func (s *Server) handleSaveCourse(w http.ResponseWriter, r *http.Request) (any, error) {
	if err := s.sharing(); err != nil {
		return nil, err
	}
	var req struct {
		ID     string      `json:"id"` // empty: a new course
		Secret string      `json:"secret"`
		Author string      `json:"author"`
		Course game.Course `json:"course"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	if len(req.Secret) < 16 || len(req.Secret) > 128 {
		return nil, badRequest("bad secret")
	}
	author, err := store.CleanName(req.Author)
	if err != nil {
		return nil, badRequest("%s", err.Error())
	}
	if err := req.Course.Validate(); err != nil {
		return nil, badRequest("%s", err.Error())
	}
	c := store.Course{ID: req.ID, Author: author, Date: s.now().UTC(), Owner: ownerHash(req.Secret), Course: req.Course}
	known := false
	for _, x := range s.store.Courses() {
		known = known || x.ID == req.ID
	}
	if !known {
		c.ID = newID()[:12]
	}
	if err := s.store.SaveCourse(c); err != nil {
		return nil, courseErr(err)
	}
	s.log.Info("course shared", "id", c.ID)
	return map[string]any{"id": c.ID}, nil
}

func (s *Server) handleDeleteCourse(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		Secret string `json:"secret"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	if err := s.store.DeleteCourse(r.PathValue("id"), ownerHash(req.Secret)); err != nil {
		return nil, courseErr(err)
	}
	return map[string]any{"ok": true}, nil
}
