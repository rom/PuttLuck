package config

import (
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func noEnv(string) (string, bool) { return "", false }

func TestDefaultsValid(t *testing.T) {
	c := Default()
	if err := c.Validate(); err != nil {
		t.Fatalf("defaults do not validate: %v", err)
	}
}

func TestExampleConfigMatchesDefaults(t *testing.T) {
	c, _, err := Load([]string{"-config", "../../configs/puttluck.json"}, noEnv, io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	want := Default()
	want.DataDir = "/var/lib/puttluck"
	if c != want {
		t.Errorf("configs/puttluck.json differs from the defaults:\n%+v\n%+v", c, want)
	}
}

func TestPrecedence(t *testing.T) {
	path := filepath.Join(t.TempDir(), "c.json")
	body := "{\n  // comment lines are allowed\n  \"port\": 7000,\n  \"defaultDifficulty\": \"hard\",\n  \"roundTtl\": \"45m\",\n  \"maxRounds\": 50\n}\n"
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	env := func(k string) (string, bool) {
		v, ok := map[string]string{"PUTTLUCK_PORT": "7100", "PUTTLUCK_DEFAULT_WORLD": "space"}[k]
		return v, ok
	}
	c, _, err := Load([]string{"-config", path, "-port", "7200"}, env, io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 7200 || c.DefaultWorld != "space" || c.DefaultDifficulty != "hard" || c.MaxRounds != 50 || c.RoundTTL.Duration != 45*time.Minute || c.TopN != 10 {
		t.Errorf("wrong precedence: %+v", c)
	}
}

func TestInvalid(t *testing.T) {
	path := filepath.Join(t.TempDir(), "c.json")
	os.WriteFile(path, []byte(`{"prot": 1}`), 0o600)
	for _, args := range [][]string{
		{"-config", path}, {"-port", "0"}, {"-port", "70000"}, {"-tls-cert", "x"}, {"-default-rules", "polo"}, {"-default-world", "moon"},
		{"-default-difficulty", "impossible"}, {"-default-language", "de"}, {"-default-theme", "beige"}, {"-listen", "example.com"},
		{"-exit-url", "javascript:alert(1)"}, {"-frame-ancestors", "a;b"}, {"-rate-limit", "NaN"}, {"-top-n", "0"}, {"-max-courses", "-1"}, {"stray"},
	} {
		if _, _, err := Load(args, noEnv, io.Discard); err == nil {
			t.Errorf("%v should be refused", args)
		}
	}
}
