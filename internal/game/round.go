package game

import (
	"errors"
	"fmt"
	"math"
	"time"
)

// Limits of a round.
const (
	MaxPlayers = 8
	MaxHoles   = 48
	maxStrokes = 99
)

// Errors that a hole report can cause.
var (
	ErrOver        = errors.New("the round is over")
	ErrImplausible = errors.New("this result is not plausible")
)

// Player is one of the people (or computer players) in a round.
type Player struct {
	Name      string `json:"name"`
	Character string `json:"character"`
	CPU       bool   `json:"cpu"`
}

// Setup starts a round.
type Setup struct {
	Rules      string   `json:"rules"`
	Difficulty string   `json:"difficulty"`
	Holes      []string `json:"holes"`
	Players    []Player `json:"players"`
}

// Result is what one player did on one hole.
type Result struct {
	Player  int     `json:"player"`
	Strokes int     `json:"strokes"`
	Coins   int     `json:"coins"`
	Seconds float64 `json:"seconds"`
	Done    bool    `json:"done"` // false: gave up or hit the stroke limit
}

// HoleReport is sent when everybody has finished a hole.
type HoleReport struct {
	Hole    int      `json:"hole"`
	Results []Result `json:"results"`
}

// Line is the running total of a player.
type Line struct {
	Score   int64
	Strokes int
	Par     int
	Aces    int
	Coins   int
	Holes   int
}

// Round is a round that is being played.
type Round struct {
	Setup    Setup
	Diff     Difficulty
	Lines    []Line
	Played   int
	cat      *Catalog
	started  time.Time
	lastHole time.Time
}

// NewRound validates the setup.
func NewRound(s Setup, cat *Catalog, now time.Time) (*Round, error) {
	d, err := FindDifficulty(s.Difficulty)
	if err != nil {
		return nil, err
	}
	if !contains(Rules, s.Rules) {
		return nil, fmt.Errorf("unknown rules %q", s.Rules)
	}
	if len(s.Players) < 1 || len(s.Players) > MaxPlayers {
		return nil, fmt.Errorf("1 to %d players", MaxPlayers)
	}
	if len(s.Holes) < 1 || len(s.Holes) > MaxHoles {
		return nil, fmt.Errorf("1 to %d holes", MaxHoles)
	}
	seen := map[string]bool{}
	for _, h := range s.Holes {
		if _, ok := cat.Holes[h]; !ok {
			return nil, fmt.Errorf("unknown hole %q", h)
		}
		if seen[h] {
			return nil, fmt.Errorf("hole %q is in the round twice", h)
		}
		seen[h] = true
	}
	for _, p := range s.Players {
		if !contains(Characters, p.Character) {
			return nil, fmt.Errorf("unknown character %q", p.Character)
		}
	}
	return &Round{Setup: s, Diff: d, Lines: make([]Line, len(s.Players)), cat: cat, started: now, lastHole: now}, nil
}

// HolePoints is the score of a hole before the difficulty multiplier
// (mirrors holeScore in web/js/core/rules.js).
func HolePoints(strokes, par, coins int, done bool) int64 {
	if !done {
		return int64(coins * 50)
	}
	v := max(50, 500+(par-strokes)*200) + coins*50
	if strokes == 1 {
		v += 500
	}
	return int64(v)
}

// AddHole checks a report and adds it to the totals.
func (r *Round) AddHole(rep HoleReport, now time.Time, minStroke time.Duration) error {
	if r.Over() {
		return ErrOver
	}
	if rep.Hole != r.Played {
		return fmt.Errorf("%w: hole %d was expected", ErrImplausible, r.Played)
	}
	h := r.cat.Holes[r.Setup.Holes[rep.Hole]]
	if len(rep.Results) < 1 || len(rep.Results) > len(r.Lines) {
		return fmt.Errorf("%w: number of results", ErrImplausible)
	}
	seen := map[int]bool{}
	total := 0
	for _, x := range rep.Results {
		if x.Player < 0 || x.Player >= len(r.Lines) || seen[x.Player] {
			return fmt.Errorf("%w: player", ErrImplausible)
		}
		seen[x.Player] = true
		if x.Strokes < 1 || x.Strokes > maxStrokes || x.Coins < 0 || x.Coins > h.Coins || math.IsNaN(x.Seconds) || x.Seconds < 0 {
			return fmt.Errorf("%w: values out of range", ErrImplausible)
		}
		total++
	}
	// Every ball needs a moment to roll: measured with the server's clock.
	if now.Sub(r.lastHole) < time.Duration(total)*minStroke {
		return fmt.Errorf("%w: too fast", ErrImplausible)
	}
	for _, x := range rep.Results {
		l := &r.Lines[x.Player]
		l.Score += int64(math.Round(float64(HolePoints(x.Strokes, h.Par, x.Coins, x.Done)) * r.Diff.Score))
		l.Strokes += x.Strokes
		l.Par += h.Par
		l.Coins += x.Coins
		l.Holes++
		if x.Strokes == 1 && x.Done {
			l.Aces++
		}
	}
	r.lastHole = now
	r.Played++
	return nil
}

// Over reports whether all holes are played.
func (r *Round) Over() bool { return r.Played >= len(r.Setup.Holes) }
