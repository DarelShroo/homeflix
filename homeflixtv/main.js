window.onload = function () {
    // Build timestamped target URL
    var timestamp = Date.now();
    var targetUrl = "https://your-domain.example.com/homeflix/?t=" + timestamp;

    var msgDiv = document.getElementById('loading-message');
    var debugDiv = document.getElementById('debug-log');
    var container = document.getElementById('webview-container');

    function showDebug() {
        // if (debugDiv) debugDiv.style.display = 'block'; // DISABLED
    }

    function appendLog(msg, level) {
        var line = '[' + (new Date()).toISOString() + '] ' + (level ? level + ': ' : '') + msg;
        console.log('[Homeflix] ' + line);
        // if (debugDiv) {
        //     debugDiv.textContent = debugDiv.textContent + line + '\n';
        //     debugDiv.scrollTop = debugDiv.scrollHeight;
        //     // showDebug(); // Don't auto-show
        // }
        // if (msgDiv) msgDiv.innerText = msg;
    }

    // Global error handlers
    window.onerror = function (message, source, lineno, colno, error) {
        appendLog('ERROR ' + message + ' at ' + source + ':' + lineno + ':' + colno, 'ERROR');
    };

    window.addEventListener('unhandledrejection', function (e) {
        appendLog('Unhandled Promise Rejection: ' + (e.reason && e.reason.stack ? e.reason.stack : String(e.reason)), 'ERROR');
    });

    // Capture script load errors specifically
    window.addEventListener('error', function (e) {
        try {
            var t = e.target || e.srcElement;
            if (t && t.tagName === 'SCRIPT') {
                appendLog('Script load error for: ' + (t.src || '(inline script)'), 'ERROR');
            }
        } catch (err) {
            appendLog('Error handler failed: ' + err, 'WARN');
        }
    }, true);

    appendLog('Target: ' + targetUrl);

    // Create iframe into container
    try {
        container.style.display = 'block';
        container.setAttribute('aria-hidden', 'false');
        container.style.zIndex = '0';

        var iframe = document.createElement('iframe');
        iframe.id = 'target-frame';
        iframe.src = targetUrl;
        iframe.style.width = '100%';
        iframe.style.height = '100%';
        iframe.style.border = '0';
        iframe.setAttribute('title', 'Homeflix content');
        container.appendChild(iframe);

        appendLog('Iframe added to DOM, waiting load event...');

        var loaded = false;
        iframe.onload = function () {
            loaded = true;
            appendLog('Iframe load event fired. Content should be visible.');
            // Visual diagnostic: add colored border so we can see if iframe is rendered
            // try { iframe.style.border = '6px solid rgba(255,0,0,0.85)'; } catch (e) { }
            // Hide loading message after successful load
            if (msgDiv) msgDiv.style.display = 'none';

            // Attempt same-origin access to inspect DOM inside iframe
            try {
                var doc = iframe.contentDocument || iframe.contentWindow.document;
                var bg = window.getComputedStyle(doc.body).backgroundColor;
                appendLog('Iframe same-origin: body background=' + bg + ' body length=' + (doc.body && doc.body.innerHTML ? doc.body.innerHTML.length : 0));
                appendLog('Iframe body snippet: ' + (doc.body && doc.body.innerText ? doc.body.innerText.slice(0, 200) : '(no text)'));
            } catch (e) {
                appendLog('Iframe appears cross-origin or cannot access DOM: ' + e, 'INFO');
            }

            // Try reading location (may be blocked cross-origin)
            try {
                appendLog('Iframe location: ' + iframe.contentWindow.location.href);
            } catch (e) {
                appendLog('Cannot read iframe location (cross-origin): ' + e, 'INFO');
            }

            // Add a small test iframe with data URL to check rendering
            /*
            try {
                var test = document.getElementById('homeflix-test-iframe');
                if (!test) {
                    test = document.createElement('iframe');
                    test.id = 'homeflix-test-iframe';
                    test.style.position = 'absolute';
                    test.style.right = '12px';
                    test.style.bottom = '12px';
                    test.style.width = '320px';
                    test.style.height = '180px';
                    test.style.zIndex = '500';
                    test.style.border = '4px solid lime';
                    test.src = 'data:text/html;charset=utf-8,<html><body style="background:#7db9ff;color:#000;margin:0;display:flex;align-items:center;justify-content:center;font-family:sans-serif">TEST IFRAME</body></html>';
                    container.appendChild(test);
                    test.onload = function () { appendLog('Test data iframe loaded. Rendering works for data iframes.'); };
                }
            } catch (e) {
                appendLog('Failed to create test iframe: ' + e, 'ERROR');
            }
            */

            // Try HEAD request to inspect headers (may be blocked by CORS if server doesn't allow)
            fetch(targetUrl, { method: 'HEAD', cache: 'no-store' }).then(function (resp) {
                appendLog('HEAD succeeded: status=' + resp.status + ' ' + resp.statusText);
                try {
                    appendLog('X-Frame-Options: ' + (resp.headers.get('x-frame-options') || '(none)'));
                    appendLog('Content-Security-Policy: ' + (resp.headers.get('content-security-policy') || '(none)'));
                } catch (e) {
                    appendLog('Could not read response headers (CORS?): ' + e, 'WARN');
                }
            }).catch(function (err) {
                appendLog('HEAD request failed: ' + err, 'ERROR');
            });
        };

        // After a timeout, if no load, attempt network diagnostics
        setTimeout(function () {
            if (!loaded) {
                appendLog('No iframe load after 8s — running network diagnostics...', 'WARN');

                // Try a fetch to see HTTP status and CORS errors
                fetch(targetUrl, { method: 'GET', cache: 'no-store' }).then(function (resp) {
                    appendLog('Fetch succeeded: status=' + resp.status + ' ' + resp.statusText);
                    return resp.text().then(function (t) {
                        var snippet = t ? t.slice(0, 200).replace(/\n/g, ' ') : '(empty)';
                        appendLog('Response body snippet: ' + snippet);
                    });
                }).catch(function (err) {
                    appendLog('Fetch failed: ' + err, 'ERROR');

                    // Try no-cors fetch (opaque) to detect CORS vs network
                    fetch(targetUrl, { method: 'GET', mode: 'no-cors', cache: 'no-store' }).then(function () {
                        appendLog('No-cors fetch succeeded (opaque response) — CORS might be blocking iframe content or resource loading.');
                    }).catch(function (err2) {
                        appendLog('No-cors fetch also failed: ' + err2, 'ERROR');
                    });
                });

                // Advise to check server and network
                appendLog('If fetch fails, verify that the device can reach the server and that the server serves content for this path.', 'INFO');
                showDebug();
            }
        }, 8000);

    } catch (e) {
        appendLog('Error creating iframe: ' + e, 'ERROR');
    }

    // Replace hard navigation with a visible feedback
    setTimeout(function () {
        appendLog('Navigating to content (iframe); kept inside container for debugging).');
    }, 100);

    // Tizen back button handling
    window.addEventListener('tizenhwkey', function (e) {
        if (e.keyName === 'back') {
            try {
                tizen.application.getCurrentApplication().exit();
            } catch (ignore) {
                window.close();
            }
        }
    });

    // Allow remote 'info' key or Enter to toggle debug display
    // Allow remote 'info' key or Enter to toggle debug display
    window.addEventListener('keydown', function (ev) {
        // '13' Enter, '457' is INFO key on some remotes. We'll handle general cases by toggling on Enter.
        if (ev.keyCode === 13 || ev.keyCode === 457) {
            // if (debugDiv) {
            //     debugDiv.style.display = (debugDiv.style.display === 'block') ? 'none' : 'block';
            // }
        }
    });
};
