// Only a failed network navigation to the station gets an offline document.
// No cache, replay, activation takeover or interception of media and APIs.
self.addEventListener('fetch',event=>{
  const {request} = event
  if (request.method!=='GET' || request.mode!=='navigate' || request.headers.has('range')) return
  const url=new URL(request.url)
  if (url.origin!==self.location.origin || url.pathname!=='/') return
  event.respondWith(fetch(request).catch(()=>new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unheard · Offline</title>
<style>
body { color-scheme:light dark; margin:0; min-height:100dvh; display:grid; place-items:center; text-align:center;
  font:1rem system-ui; color:light-dark(#17372f,#f7f1df); background:light-dark(#fbf8ef,#1b1b1a) }
h1 { font: bold 1.6rem Georgia,serif }
a { display:inline-block; padding:12px 24px; border-radius:24px; background:#17372f; color:white; border:1px solid }
</style>
<main><h1>Unheard</h1><p>Connect to the internet to listen.</p><a href="/">Retry</a></main></html>`,
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}})))
})
