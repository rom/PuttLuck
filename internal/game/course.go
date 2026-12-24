package game

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode"
)

// Course is a hole made in the course editor. It is stored and handed out
// as data; the browser builds it with the same code as the built-in holes.
type Course struct {
	Name  string           `json:"name"`
	Theme string           `json:"theme"`
	Par   int              `json:"par"`
	Tip   string           `json:"tip,omitempty"`
	Map   []string         `json:"map"`
	Hgt   []string         `json:"hgt,omitempty"`
	Objs  []map[string]any `json:"objs"`
}

const (
	surfaces = " _.,sidgwl12345678"
	heights  = " 0123456789^v<>"
)

var objTypes = map[string]bool{"tee": true, "hole": true, "wall": true, "block": true, "post": true, "bumper": true, "popper": true,
	"orbiter": true, "swinger": true, "windmill": true, "spinner": true, "mover": true, "gate": true, "pipe": true, "loop": true,
	"cannon": true, "spring": true, "boost": true, "conveyor": true, "fan": true, "magnet": true, "ramp": true, "mound": true,
	"coin": true, "deco": true}

var objKeys = map[string]bool{"t": true, "x": true, "y": true, "x2": true, "y2": true, "rot": true, "w": true, "h": true, "r": true,
	"rad": true, "n": true, "len": true, "arms": true, "period": true, "phase": true, "duty": true, "dx": true, "dy": true,
	"speed": true, "power": true, "up": true, "force": true, "s": true, "skin": true, "k": true}

func text(s string, max int) error {
	if len([]rune(s)) > max {
		return fmt.Errorf("text is longer than %d characters", max)
	}
	for _, r := range s {
		if unicode.IsControl(r) {
			return errors.New("text has control characters")
		}
	}
	return nil
}

// Validate checks every field, so that only course data can be stored.
func (c *Course) Validate() error {
	c.Name = strings.Join(strings.Fields(c.Name), " ")
	if c.Name == "" {
		return errors.New("the course needs a name")
	}
	if err := text(c.Name, 40); err != nil {
		return err
	}
	if err := text(c.Tip, 140); err != nil {
		return err
	}
	if !contains(WorldIDs, c.Theme) {
		return errors.New("unknown theme")
	}
	if c.Par < 1 || c.Par > 9 {
		return errors.New("par must be 1-9")
	}
	grid := func(rows []string, chars string) error {
		if len(rows) > 24 {
			return errors.New("the course may have at most 24 rows")
		}
		for _, r := range rows {
			if len(r) > 32 {
				return errors.New("the course may have at most 32 columns")
			}
			for _, ch := range r {
				if !strings.ContainsRune(chars, ch) {
					return fmt.Errorf("unknown cell %q", ch)
				}
			}
		}
		return nil
	}
	if len(c.Map) == 0 {
		return errors.New("the course is empty")
	}
	if err := grid(c.Map, surfaces); err != nil {
		return err
	}
	if err := grid(c.Hgt, heights); err != nil {
		return err
	}
	if len(c.Objs) > 200 {
		return errors.New("the course may have at most 200 objects")
	}
	count := map[string]int{}
	for _, o := range c.Objs {
		t, _ := o["t"].(string)
		if !objTypes[t] {
			return errors.New("unknown object")
		}
		count[t]++
		for k, v := range o {
			if !objKeys[k] {
				return fmt.Errorf("unknown property %q", k)
			}
			switch v := v.(type) {
			case string:
				if k != "t" && k != "skin" && k != "k" || len(v) > 24 || strings.ContainsFunc(v, func(r rune) bool { return (r < 'a' || r > 'z') && (r < '0' || r > '9') }) {
					return fmt.Errorf("bad value for %q", k)
				}
			case float64:
				if math.Abs(v) > 400 || k == "t" || k == "skin" || k == "k" {
					return fmt.Errorf("bad value for %q", k)
				}
				if (k == "n" || k == "arms") && (v < 1 || v > 12) {
					return fmt.Errorf("%q must be 1-12", k)
				}
			default:
				return fmt.Errorf("bad value for %q", k)
			}
		}
	}
	if count["tee"] != 1 || count["hole"] != 1 {
		return errors.New("the course needs one tee and one hole")
	}
	return nil
}
