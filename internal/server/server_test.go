package server

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/rom/puttluck/internal/config"
	"github.com/rom/puttluck/internal/store"
	"github.com/rom/puttluck/web"
)

type client struct {
	t *testing.T
	s *Server
	h http.Handler
}

func newClient(t *testing.T, mod func(*config.Config)) *client {
	t.Helper()
	cfg := config.Default()
	if mod != nil {
		mod(&cfg)
	}
	st, err := store.Open(t.TempDir(), cfg.MaxScores, cfg.MaxCourses)
	if err != nil {
		t.Fatal(err)
	}
	s, err := New(cfg, web.FS, st, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	return &client{t, s, s.Handler()}
}

func (c *client) do(method, path, body string, hdr ...string) (int, map[string]any, http.Header) {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if method == http.MethodPost {
		r.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	c.h.ServeHTTP(w, r)
	var v map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &v)
	return w.Code, v, w.Header()
}

func TestStaticAndHeaders(t *testing.T) {
	c := newClient(t, nil)
	for path, want := range map[string]int{"/healthz": 200, "/": 200, "/js/main.js": 200, "/levels/garden.json": 200, "/js": 404, "/../go.mod": 307, "/nope": 404, "/api/nope": 404} {
		code, _, h := c.do("GET", path, "")
		if code != want && !(want == 307 && code >= 300 && code < 500) {
			t.Errorf("%s: %d, want %d", path, code, want)
		}
		if !strings.Contains(h.Get("Content-Security-Policy"), "script-src 'self';") || h.Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: security headers missing", path)
		}
	}
	if code, _, _ := c.do("DELETE", "/", ""); code != 405 {
		t.Errorf("DELETE: %d", code)
	}
}

const setup = `{"rules":"stroke","difficulty":"normal","holes":["garden-1"],"players":[{"name":"Åsa","character":"greta"},{"name":"Bot","character":"zorp","cpu":true}]}`

func TestRoundToTopList(t *testing.T) {
	c := newClient(t, nil)
	now := time.Unix(5000, 0)
	c.s.now = func() time.Time { return now }
	code, v, _ := c.do("POST", "/api/rounds", setup)
	if code != 200 {
		t.Fatalf("create: %d %v", code, v)
	}
	id := v["id"].(string)
	if code, _, _ := c.do("POST", "/api/scores", `{"round":"`+id+`"}`); code != 409 {
		t.Errorf("early submit: %d", code)
	}
	now = now.Add(20 * time.Second)
	if code, v, _ := c.do("POST", "/api/rounds/"+id+"/holes", `{"hole":0,"results":[{"player":0,"strokes":1,"coins":0,"seconds":9,"done":true},{"player":1,"strokes":2,"coins":0,"seconds":9,"done":true}]}`); code != 200 || v["over"] != true {
		t.Fatalf("hole: %d %v", code, v)
	}
	code, v, _ = c.do("POST", "/api/scores", `{"round":"`+id+`","name":"Hacker","score":99999999,"difficulty":"insane"}`)
	if code != 200 || len(v["places"].([]any)) != 1 {
		t.Fatalf("submit: %d %v", code, v)
	}
	if code, _, _ := c.do("POST", "/api/scores", `{"round":"`+id+`"}`); code != 409 {
		t.Errorf("second submit: %d", code)
	}
	_, v, _ = c.do("GET", "/api/scores?difficulty=all", "")
	e := v["entries"].([]any)
	if len(e) != 1 {
		t.Fatalf("entries: %v", e)
	}
	if x := e[0].(map[string]any); x["name"] != "Åsa" || x["score"].(float64) != 1200 || x["difficulty"] != "normal" {
		t.Errorf("entry %v", x)
	}
}

func TestRefusals(t *testing.T) {
	c := newClient(t, nil)
	if code, _, _ := c.do("POST", "/api/rounds", setup, "Sec-Fetch-Site", "cross-site"); code != 403 {
		t.Errorf("cross-site: %d", code)
	}
	if code, _, _ := c.do("POST", "/api/rounds", setup, "Origin", "https://evil.example"); code != 403 {
		t.Errorf("foreign origin: %d", code)
	}
	if code, _, _ := c.do("POST", "/api/rounds", setup, "Content-Type", "text/plain"); code != 415 {
		t.Errorf("content type: %d", code)
	}
	if code, _, _ := c.do("POST", "/api/rounds", strings.Repeat("x", 100<<10)); code != 400 {
		t.Errorf("large body: %d", code)
	}
	limited := newClient(t, func(c *config.Config) { c.RateLimit = 0.001; c.MaxRounds = 5 })
	limited.s.limiter = newLimiter(0.001, 2)
	var last int
	for i := 0; i < 4; i++ {
		last, _, _ = limited.do("GET", "/api/info", "")
	}
	if last != 429 {
		t.Errorf("rate limit: %d", last)
	}
}

func TestCourses(t *testing.T) {
	c := newClient(t, nil)
	body := func(id, secret string) string {
		return `{"id":"` + id + `","secret":"` + secret + `","author":"Åsa","course":{"name":"Mine","theme":"candy","par":3,"map":["....."],"objs":[{"t":"tee","x":0.5,"y":0.5},{"t":"hole","x":4.5,"y":0.5}]}}`
	}
	code, v, _ := c.do("POST", "/api/courses", body("", "0123456789abcdef"))
	if code != 200 {
		t.Fatalf("share: %d %v", code, v)
	}
	id := v["id"].(string)
	if code, v, _ := c.do("GET", "/api/courses/"+id, ""); code != 200 || v["owner"] != nil {
		t.Errorf("get: %d %v", code, v)
	}
	if code, _, _ := c.do("POST", "/api/courses", body(id, "another-secret-xyz")); code != 403 {
		t.Errorf("foreign change: %d", code)
	}
	if code, v, _ := c.do("POST", "/api/courses", body(id, "0123456789abcdef")); code != 200 || v["id"] != id {
		t.Errorf("own change: %d %v", code, v)
	}
	if code, _, _ := c.do("POST", "/api/courses/"+id+"/delete", `{"secret":"0123456789abcdef"}`); code != 200 {
		t.Errorf("delete: %d", code)
	}
	off := newClient(t, func(c *config.Config) { c.CourseSharing = false })
	if code, _, _ := off.do("POST", "/api/courses", body("", "0123456789abcdef")); code != 403 {
		t.Errorf("sharing off: %d", code)
	}
}
