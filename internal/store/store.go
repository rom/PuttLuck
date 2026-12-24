// Package store keeps the high score table and the shared courses in JSON
// files written atomically.
package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/rom/puttluck/internal/game"
)

// Entry is one row of the high score table.
type Entry struct {
	Name       string    `json:"name"`
	Score      int64     `json:"score"`
	Date       time.Time `json:"date"`
	Difficulty string    `json:"difficulty"`
	Rules      string    `json:"rules"`
	Character  string    `json:"character"`
	Holes      int       `json:"holes"`
	Strokes    int       `json:"strokes"`
	ToPar      int       `json:"toPar"`
	Aces       int       `json:"aces"`
	Players    int       `json:"players"`
}

// Course is a shared course with its bookkeeping. The hash of the secret
// that its maker holds decides who may change or delete it.
type Course struct {
	ID     string      `json:"id"`
	Author string      `json:"author"`
	Date   time.Time   `json:"date"`
	Owner  string      `json:"owner"`
	Course game.Course `json:"course"`
}

// Errors of the course list.
var (
	ErrFull     = errors.New("the server has no room for more courses")
	ErrNotFound = errors.New("no such course")
	ErrNotYours = errors.New("this course belongs to somebody else")
)

// Store holds scores and shared courses.
type Store struct {
	mu         sync.Mutex
	dir        string
	maxScores  int
	maxCourses int
	scores     map[string][]Entry // by difficulty
	courses    []*Course          // newest first
}

// Open loads the store from dir (creating it if needed).
func Open(dir string, maxScores, maxCourses int) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{dir: dir, maxScores: maxScores, maxCourses: maxCourses, scores: map[string][]Entry{}}
	var list []Entry
	if err := readJSON(filepath.Join(dir, "scores.json"), &list); err != nil {
		return nil, err
	}
	for _, e := range list {
		s.scores[e.Difficulty] = append(s.scores[e.Difficulty], e)
	}
	for d := range s.scores {
		s.sortTrim(d)
	}
	if err := readJSON(filepath.Join(dir, "courses.json"), &s.courses); err != nil {
		return nil, err
	}
	return s, nil
}

func readJSON(path string, v any) error {
	if st, err := os.Stat(path); err == nil && st.Size() > 64<<20 {
		return errors.New(path + ": file too large")
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

// writeJSON writes atomically: temp file, fsync, rename.
func writeJSON(path string, v any) error {
	b, err := json.MarshalIndent(v, "", " ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if _, err := f.Write(b); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (s *Store) sortTrim(d string) {
	l := s.scores[d]
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].Score != l[j].Score {
			return l[i].Score > l[j].Score
		}
		return l[i].Date.Before(l[j].Date)
	})
	if len(l) > s.maxScores {
		l = l[:s.maxScores]
	}
	s.scores[d] = l
}

// CleanName validates a player name: 1-16 letters, digits, spaces, '-',
// '_', '.' or an apostrophe.
func CleanName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" {
		return "", errors.New("please enter a name")
	}
	if len([]rune(name)) > 16 {
		return "", errors.New("the name may have at most 16 characters")
	}
	for _, r := range name {
		if !(unicode.IsLetter(r) || unicode.IsDigit(r) || r == ' ' || r == '-' || r == '_' || r == '.' || r == '\'') {
			return "", errors.New("the name may only contain letters, digits, spaces and - _ . '")
		}
	}
	return name, nil
}

// Add records a score and returns its rank (1-based) in its difficulty,
// or 0 when it did not make the list.
func (s *Store) Add(e Entry) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.scores[e.Difficulty] = append(s.scores[e.Difficulty], e)
	s.sortTrim(e.Difficulty)
	rank := 0
	for i, x := range s.scores[e.Difficulty] {
		if x.Date.Equal(e.Date) && x.Name == e.Name && x.Score == e.Score {
			rank = i + 1
			break
		}
	}
	return rank, s.saveScores()
}

func (s *Store) saveScores() error {
	var all []Entry
	for _, l := range s.scores {
		all = append(all, l...)
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Score > all[j].Score })
	return writeJSON(filepath.Join(s.dir, "scores.json"), all)
}

// Top returns the best n entries of a difficulty ("all" merges them).
func (s *Store) Top(difficulty string, n int) []Entry {
	s.mu.Lock()
	defer s.mu.Unlock()
	var l []Entry
	if difficulty == "all" || difficulty == "" {
		for _, x := range s.scores {
			l = append(l, x...)
		}
	} else {
		l = append(l, s.scores[difficulty]...)
	}
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].Score != l[j].Score {
			return l[i].Score > l[j].Score
		}
		return l[i].Date.Before(l[j].Date)
	})
	if len(l) > n {
		l = l[:n]
	}
	if l == nil {
		l = []Entry{}
	}
	return l
}

// Courses returns copies of all shared courses, newest first.
func (s *Store) Courses() []Course {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Course, 0, len(s.courses))
	for _, c := range s.courses {
		out = append(out, *c)
	}
	return out
}

// SaveCourse adds a course, or replaces the one with the same id if the
// owner matches.
func (s *Store) SaveCourse(c Course) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := make([]*Course, 0, len(s.courses)+1)
	next = append(next, &c)
	found := false
	for _, x := range s.courses {
		if x.ID != c.ID {
			next = append(next, x)
			continue
		}
		if x.Owner != c.Owner {
			return ErrNotYours
		}
		found = true
	}
	if !found && len(s.courses) >= s.maxCourses {
		return ErrFull
	}
	return s.replaceCourses(next)
}

// DeleteCourse removes a course. Only its owner can.
func (s *Store) DeleteCourse(id, owner string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := make([]*Course, 0, len(s.courses))
	found := false
	for _, x := range s.courses {
		if x.ID != id {
			next = append(next, x)
			continue
		}
		if x.Owner != owner {
			return ErrNotYours
		}
		found = true
	}
	if !found {
		return ErrNotFound
	}
	return s.replaceCourses(next)
}

func (s *Store) replaceCourses(next []*Course) error {
	if err := writeJSON(filepath.Join(s.dir, "courses.json"), next); err != nil {
		return err
	}
	s.courses = next
	return nil
}
