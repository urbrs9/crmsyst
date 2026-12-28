/* Apply the saved theme and the user's colours (Settings → «Вигляд») before first paint: no flash. Old value 'light' → beige. */
try {
  var t = localStorage.getItem('crm-theme') === 'dark' ? 'dark' : 'beige';
  var r = document.documentElement;
  r.dataset.theme = t;
  r.style.colorScheme = t === 'dark' ? 'dark' : 'light';
  if (t === 'dark') document.querySelector('meta[name="theme-color"]').setAttribute('content', '#191614');
  var css = localStorage.getItem('crm-theme-custom-css');
  if (css) {
    var s = document.createElement('style');
    s.id = 'lavka-custom-colors';
    s.textContent = css;
    document.head.appendChild(s);
  }
} catch (e) {}
