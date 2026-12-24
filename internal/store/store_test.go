package store

import (
	"errors"
	"testing"
	"time"

	"github.com/rom/puttluck/internal/game"
)

func TestScores(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, 3, 2)
	if err != nil {
		t.Fatal(err)
	}
	for i, v := range []int64{100, 300, 200, 50} {
		rank, err := s.Add(Entry{Name: "A", Score: v, Difficulty: "easy", Date: time.Unix(int64(i), 0)})
		if err != nil {
			t.Fatal(err)
		}
		if want := []int{1, 1, 2, 0}[i]; rank != want {
			t.Errorf("score %d: rank %d, want %d", v, rank, want)
		}
	}
	s, err = Open(dir, 3, 2)
	if err != nil {
		t.Fatal(err)
	}
	if l := s.Top("all", 10); len(l) != 3 || l[0].Score != 300 {
		t.Errorf("reloaded: %+v", l)
	}
}

func TestCourses(t *testing.T) {
	s, _ := Open(t.TempDir(), 3, 2)
	c := Course{ID: "a", Owner: "me", Course: game.Course{Name: "one"}}
	if err := s.SaveCourse(c); err != nil {
		t.Fatal(err)
	}
	c.Course.Name = "two"
	if err := s.SaveCourse(c); err != nil || len(s.Courses()) != 1 || s.Courses()[0].Course.Name != "two" {
		t.Errorf("replace: %v %+v", err, s.Courses())
	}
	c.Owner = "you"
	if err := s.SaveCourse(c); !errors.Is(err, ErrNotYours) {
		t.Errorf("foreign save: %v", err)
	}
	if err := s.DeleteCourse("a", "you"); !errors.Is(err, ErrNotYours) {
		t.Errorf("foreign delete: %v", err)
	}
	s.SaveCourse(Course{ID: "b"})
	if err := s.SaveCourse(Course{ID: "c"}); !errors.Is(err, ErrFull) {
		t.Errorf("full: %v", err)
	}
	if err := s.DeleteCourse("a", "me"); err != nil || len(s.Courses()) != 1 {
		t.Errorf("delete: %v", err)
	}
}

func TestCleanName(t *testing.T) {
	if n, err := CleanName("  Åke  O'Neil "); err != nil || n != "Åke O'Neil" {
		t.Errorf("%q %v", n, err)
	}
	for _, n := range []string{"", "  ", "<b>", "12345678901234567"} {
		if _, err := CleanName(n); err == nil {
			t.Errorf("%q accepted", n)
		}
	}
}
