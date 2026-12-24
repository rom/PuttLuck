// Package game knows the holes, the difficulties and how a round is scored.
// The browser plays the game; this package decides what goes on the top list.
package game

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"strings"
)

// Difficulty is a difficulty level with its score multiplier
// (mirrors DIFFICULTIES in web/js/core/rules.js; a test compares them).
type Difficulty struct {
	ID    string  `json:"id"`
	Score float64 `json:"score"`
}

// Difficulties, easiest first.
var Difficulties = []Difficulty{
	{"superEasy", 0.5}, {"easy", 0.75}, {"normal", 1}, {"hard", 1.4}, {"superHard", 1.9}, {"insane", 2.5},
}

// Rules are the ids of the rule sets.
var Rules = []string{"stroke", "luck", "match", "skins", "stableford", "survivor", "speed", "teams"}

// Characters are the ids of the golfers.
var Characters = []string{"birger", "greta", "bogey", "hookshot", "dolores", "clanks", "moose", "zorp"}

// FindDifficulty returns the difficulty with this id.
func FindDifficulty(id string) (Difficulty, error) {
	for _, d := range Difficulties {
		if d.ID == id {
			return d, nil
		}
	}
	return Difficulty{}, fmt.Errorf("unknown difficulty %q", id)
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

// Hole is what the server needs to know about a built-in hole.
type Hole struct {
	ID    string `json:"id"`
	World string `json:"world"`
	Name  string `json:"name"`
	Par   int    `json:"par"`
	Coins int    `json:"coins"`
}

// Catalog holds the built-in holes.
type Catalog struct {
	Holes  map[string]Hole
	Order  []string
	Worlds []string
}

// WorldIDs is the order of the worlds.
var WorldIDs = []string{"garden", "pirate", "candy", "haunt", "frost", "dino", "space", "casino"}

// LoadCatalog reads levels/*.json, the same files the browser plays from.
func LoadCatalog(fsys fs.FS) (*Catalog, error) {
	c := &Catalog{Holes: map[string]Hole{}, Worlds: WorldIDs}
	for _, w := range WorldIDs {
		b, err := fs.ReadFile(fsys, path.Join("levels", w+".json"))
		if err != nil {
			return nil, err
		}
		var f struct {
			ID     string `json:"id"`
			Levels []struct {
				ID   string `json:"id"`
				Name string `json:"name"`
				Par  int    `json:"par"`
				Objs []struct {
					T string `json:"t"`
				} `json:"objs"`
			} `json:"levels"`
		}
		if err := json.Unmarshal(b, &f); err != nil {
			return nil, fmt.Errorf("levels/%s.json: %w", w, err)
		}
		for _, l := range f.Levels {
			if !strings.HasPrefix(l.ID, w+"-") || l.Par < 1 || l.Par > 9 {
				return nil, fmt.Errorf("levels/%s.json: bad hole %q", w, l.ID)
			}
			if _, dup := c.Holes[l.ID]; dup {
				return nil, fmt.Errorf("hole %q exists twice", l.ID)
			}
			h := Hole{ID: l.ID, World: w, Name: l.Name, Par: l.Par}
			for _, o := range l.Objs {
				if o.T == "coin" {
					h.Coins++
				}
			}
			c.Holes[l.ID] = h
			c.Order = append(c.Order, l.ID)
		}
	}
	return c, nil
}
