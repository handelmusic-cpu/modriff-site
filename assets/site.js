/* modriff.com's one shared script: the visit counter and the email sign-up. Every public page loads it
   with <script defer src="/assets/site.js">. Fill in the three values below and both switch on; while a
   value is empty, its half does nothing at all (no request, no form on screen).

   cfToken      Cloudflare Web Analytics > Add a site > modriff.com > the "token" in the snippet it shows.
   kitNews      Kit > Grow > Landing Pages & Forms > the "News" form > Publish > HTML: the number in
   kitTeachers  action="https://app.kit.com/forms/NUMBER/subscriptions". Two forms, so teachers are a
                list of their own (for classroom and school offers) without asking Kit for tags.

   Visit counts are Cloudflare's: no cookies and nothing stored on the device, so no consent banner, and
   only on modriff.com itself (a local copy, a preview or the lab pages count nothing). Music Playground
   does not load this file: it is made for children's classes and the site promised it no analytics. */
var MODRIFF_SITE = {
  cfToken: '387caf2c80f6483b8f915d13ead10713',
  kitNews: '',
  kitTeachers: ''
};

(function () {
  var C = MODRIFF_SITE;
  var live = location.hostname === 'modriff.com' || location.hostname === 'www.modriff.com';

  if (C.cfToken && live && !/^\/(lab|archive)\//.test(location.pathname)) {
    var s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    // The beacon reads its token from this attribute on its own <script>, inserted or not.
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: C.cfToken }));
    document.head.appendChild(s);
  }

  // The sign-up is a plain form posted to Kit: Kit stores the address, sends the confirm-your-address
  // email (double opt-in) and then shows the page set as the form's success page (thanks.html).
  // Nothing goes through this site. The form stays hidden until there is a form to post to.
  function wire() {
    var forms = document.querySelectorAll('form[data-signup]');
    for (var i = 0; i < forms.length; i++) (function (f) {
      if (!C.kitNews) return;
      var box = f.closest('[data-signup-box]') || f;
      box.hidden = false;
      var shop = document.querySelector('[data-signup-fallback]');
      if (shop) shop.hidden = true;
      function target() {
        var t = f.querySelector('input[name=signup-who]:checked');
        var id = t && t.value === 'teacher' && C.kitTeachers ? C.kitTeachers : C.kitNews;
        return 'https://app.kit.com/forms/' + encodeURIComponent(id) + '/subscriptions';
      }
      // No teachers form yet: one list for everyone, so the choice would mean nothing.
      if (!C.kitTeachers) { var who = f.querySelector('[data-signup-who]'); if (who) who.hidden = true; }
      f.action = target();
      f.addEventListener('change', function () { f.action = target(); });
      f.addEventListener('submit', function () { f.action = target(); });
    })(forms[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
