// Package web holds the browser client, embedded into the binary.
package web

import "embed"

// FS is the web client: index.html, css/, js/, fonts/, img/, levels/ and vendor/.
//
//go:embed index.html favicon.svg manifest.webmanifest css js fonts img levels vendor
var FS embed.FS
