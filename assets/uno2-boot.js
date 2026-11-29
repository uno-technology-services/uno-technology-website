/* uno2-boot: runs in <head> before first paint. Sets lang, dir and theme from the saved keys (defaults: Arabic, light). */
(function () {
  var l = 'ar', t = 'light';
  try { if (localStorage.getItem('uno-lang') === 'en') l = 'en'; if (localStorage.getItem('uno-theme') === 'dark') t = 'dark'; } catch (e) {}
  var h = document.documentElement;
  h.lang = l; h.dir = l === 'en' ? 'ltr' : 'rtl'; h.setAttribute('data-theme', t);
})();
