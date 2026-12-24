package server

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sync"
	"time"

	"github.com/rom/puttluck/internal/game"
)

// liveRound is a round with its lock and bookkeeping.
type liveRound struct {
	mu        sync.Mutex
	r         *game.Round
	owner     string // client address
	lastUsed  time.Time
	submitted bool
}

// rounds keeps the running rounds in memory.
type rounds struct {
	mu    sync.Mutex
	m     map[string]*liveRound
	max   int
	maxIP int
	ttl   time.Duration
	nowFn func() time.Time
}

func newRounds(max, maxIP int, ttl time.Duration) *rounds {
	return &rounds{m: map[string]*liveRound{}, max: max, maxIP: maxIP, ttl: ttl, nowFn: time.Now}
}

var errTooMany = errors.New("too many rounds are running, please try again later")

func newID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

func (rs *rounds) add(r *game.Round, owner string) (string, error) {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	rs.sweepLocked()
	per := 0
	var oldest *liveRound
	var oldestID string
	for id, lr := range rs.m {
		if lr.owner == owner {
			per++
			if oldest == nil || lr.lastUsed.Before(oldest.lastUsed) {
				oldest, oldestID = lr, id
			}
		}
	}
	if per >= rs.maxIP && oldest != nil {
		// starting a new round abandons the oldest one
		delete(rs.m, oldestID)
	}
	if len(rs.m) >= rs.max {
		return "", errTooMany
	}
	id := newID()
	rs.m[id] = &liveRound{r: r, owner: owner, lastUsed: rs.nowFn()}
	return id, nil
}

func (rs *rounds) get(id string) *liveRound {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	lr := rs.m[id]
	if lr != nil {
		lr.lastUsed = rs.nowFn()
	}
	return lr
}

// sweep drops idle rounds; call periodically.
func (rs *rounds) sweep() {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	rs.sweepLocked()
}

func (rs *rounds) sweepLocked() {
	now := rs.nowFn()
	for id, lr := range rs.m {
		if now.Sub(lr.lastUsed) > rs.ttl {
			delete(rs.m, id)
		}
	}
}

func (rs *rounds) count() int {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	return len(rs.m)
}
