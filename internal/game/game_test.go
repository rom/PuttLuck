package game

import (
	"errors"
	"os"
	"regexp"
	"strconv"
	"testing"
	"time"
)

func catalog(t *testing.T) *Catalog {
	t.Helper()
	c, err := LoadCatalog(os.DirFS("../../web"))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestCatalog(t *testing.T) {
	c := catalog(t)
	if len(c.Order) < 40 {
		t.Errorf("only %d holes", len(c.Order))
	}
}

// The browser shows the score as it is earned, the server decides it.
func TestClientAgrees(t *testing.T) {
	b, err := os.ReadFile("../../web/js/core/rules.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range Difficulties {
		m := regexp.MustCompile(`\n  ` + d.ID + `: \{.*?score: ([0-9.]+)`).FindSubmatch(b)
		if m == nil {
			t.Fatalf("%s is missing in rules.js", d.ID)
		}
		if v, _ := strconv.ParseFloat(string(m[1]), 64); v != d.Score {
			t.Errorf("%s: client %v, server %v", d.ID, v, d.Score)
		}
	}
	for _, r := range Rules {
		if !regexp.MustCompile(`\n  ` + r + `: \{ name:`).Match(b) {
			t.Errorf("rules %q are missing in rules.js", r)
		}
	}
}

func TestRound(t *testing.T) {
	c, t0 := catalog(t), time.Unix(1000, 0)
	s := Setup{Rules: "stroke", Difficulty: "hard", Holes: c.Order[:2], Players: []Player{{Name: "A", Character: "greta"}, {Name: "B", Character: "zorp", CPU: true}}}
	r, err := NewRound(s, c, t0)
	if err != nil {
		t.Fatal(err)
	}
	par := c.Holes[c.Order[0]].Par
	rep := HoleReport{Hole: 0, Results: []Result{{Player: 0, Strokes: 1, Coins: 1, Seconds: 9, Done: true}, {Player: 1, Strokes: par, Done: true}}}
	if err := r.AddHole(rep, t0.Add(time.Second), time.Second); !errors.Is(err, ErrImplausible) {
		t.Errorf("too fast must be refused: %v", err)
	}
	if err := r.AddHole(rep, t0.Add(9*time.Second), time.Second); err != nil {
		t.Fatal(err)
	}
	want := int64(float64(500+(par-1)*200+500+50)*1.4 + 0.5)
	if r.Lines[0].Score != want || r.Lines[0].Aces != 1 {
		t.Errorf("score %d, want %d", r.Lines[0].Score, want)
	}
	for _, bad := range []HoleReport{
		{Hole: 0, Results: rep.Results}, {Hole: 1}, {Hole: 1, Results: []Result{{Player: 0, Strokes: 0}}},
		{Hole: 1, Results: []Result{{Player: 0, Strokes: 1, Coins: 99}}}, {Hole: 1, Results: []Result{{Player: 2, Strokes: 1}}},
		{Hole: 1, Results: []Result{{Player: 0, Strokes: 1}, {Player: 0, Strokes: 1}}},
	} {
		if err := r.AddHole(bad, t0.Add(time.Hour), time.Second); !errors.Is(err, ErrImplausible) {
			t.Errorf("%+v accepted: %v", bad, err)
		}
	}
}

func TestSetupRefused(t *testing.T) {
	c := catalog(t)
	p := []Player{{Name: "A", Character: "greta"}}
	for _, s := range []Setup{
		{Rules: "polo", Difficulty: "easy", Holes: c.Order[:1], Players: p}, {Rules: "stroke", Difficulty: "x", Holes: c.Order[:1], Players: p},
		{Rules: "stroke", Difficulty: "easy", Players: p}, {Rules: "stroke", Difficulty: "easy", Holes: c.Order[:1]},
		{Rules: "stroke", Difficulty: "easy", Holes: []string{"garden-1", "garden-1"}, Players: p},
		{Rules: "stroke", Difficulty: "easy", Holes: []string{"nope"}, Players: p},
		{Rules: "stroke", Difficulty: "easy", Holes: c.Order[:1], Players: make([]Player, 9)},
	} {
		if _, err := NewRound(s, c, time.Now()); err == nil {
			t.Errorf("%+v accepted", s)
		}
	}
}

func TestCourseValidate(t *testing.T) {
	ok := func() Course {
		return Course{Name: " My  course ", Theme: "space", Par: 3, Map: []string{"....", ",,ww"}, Hgt: []string{"0>11", "0000"},
			Objs: []map[string]any{{"t": "tee", "x": 0.5, "y": 0.5}, {"t": "hole", "x": 3.5, "y": 0.5}, {"t": "post", "x": 2.0, "y": 1.0, "skin": "gnome"}}}
	}
	c := ok()
	if err := c.Validate(); err != nil || c.Name != "My course" {
		t.Fatalf("%v %q", err, c.Name)
	}
	for i, f := range []func(c *Course){
		func(c *Course) { c.Name = "" }, func(c *Course) { c.Theme = "x" }, func(c *Course) { c.Map = []string{"<b>"} },
		func(c *Course) { c.Map = nil }, func(c *Course) { c.Par = 0 }, func(c *Course) { c.Objs = c.Objs[:1] },
		func(c *Course) { c.Objs[2]["skin"] = "<img>" }, func(c *Course) { c.Objs[2]["evil"] = 1.0 },
		func(c *Course) { c.Objs[2]["x"] = 1e9 }, func(c *Course) { c.Objs[2]["x"] = map[string]any{} },
		func(c *Course) { c.Objs[2]["n"] = 100.0 }, func(c *Course) { c.Objs[2]["t"] = "bomb" }, func(c *Course) { c.Hgt = []string{"x"} },
	} {
		c := ok()
		f(&c)
		if c.Validate() == nil {
			t.Errorf("case %d accepted", i)
		}
	}
}
