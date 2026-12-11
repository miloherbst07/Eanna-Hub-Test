// Éanna Hub settings.
//
// FIREBASE: leave `firebase` as null to run in DEMO MODE (everything is saved in
// this browser only, nothing is shared). To go live, create a free Firebase
// project, add a Web app, and paste its config object here. See README.md.
window.HUB_CONFIG = {
  // Set firebase to null to go back to demo mode. Adding ?demo to the address also opens demo mode (saved in that browser only).
  firebase: /[?&]demo\b/.test(location.search) ? null : {
    apiKey: "AIzaSyBcgxf4lPm1W2aMsXpxqicYte4x0PCGS_o",
    // TEST HUB: own Firebase project, sign-in by Google pop-up (no home-screen sign-in helper)
    authDomain: (window.HUB_SELF_AUTH = false) ? "" : "eanna-hub-test.firebaseapp.com",
    projectId: "eanna-hub-test",
    storageBucket: "eanna-hub-test.firebasestorage.app",
    messagingSenderId: "854954419379",
    appId: "1:854954419379:web:ac681258cc5fd783c6fcc6"
  },

  // Demo mode only: the club code coaches type to send a score-sheet.
  // In live mode the code is stored privately in Firebase (Admin › Settings).
  demoClubCode: "EANNA26",

  // Phone notifications (Web Push). Public half of the push key; the private half is the
  // VAPID_PRIVATE_KEY secret the sender (tools/send_push.py) uses on GitHub.
  pushKey: "BA10qiicnGoeGh505x9dfHXIeURCUHpHAbpug5RCwahHcB6AAkr84HqNSPgDgPRDYB8yZRKKqO-KfeBIzMFPByI",

  clubName: "Éanna Basketball",
  season: "2026/27"
};

// Safety: only real images and safe links ever reach src="" / href="" (stops code hidden in a photo or link)
window.safeSrc = s => (typeof s === 'string' && (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https:\/\/[^"'<>\s`]+$/.test(s) || /^assets\/[\w\/.-]+$/.test(s))) ? s : '';
window.safeHref = s => (typeof s === 'string' && (/^https:\/\/[^"'<>\s`]+$/.test(s) || /^mailto:[^"'<>\s`]+$/.test(s) || /^#[^"'<>\s`]*$/.test(s) || /^data:text\/calendar[^"'<>`]*$/.test(s))) ? s : '#';

// Friendly-words check: stops the obvious rude words and slurs before they're sent (moderators still handle the rest).
// Add words to RUDE if something gets through. Letters like 4→a, 3→e, 1→i, 0→o, $→s are read as letters.
(function(){
  const RUDE = ['fuck','fucker','fucking','fck','fuk','shit','shite','bitch','bastard','cunt','dick','dickhead','prick','cock','pussy','wanker','wank','twat','slut','whore','arse','arsehole','asshole','bollocks','bellend','knob','knobhead','retard','retarded','spastic','faggot','fag','dyke','tranny','nigger','nigga','paki','chink','gyppo','knacker','pikey','kys','kill yourself','go die','sex','porn','nudes','send pics'];
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/4|@/g,'a').replace(/3/g,'e').replace(/1|!|\|/g,'i').replace(/0/g,'o').replace(/\$|5/g,'s').replace(/7/g,'t').replace(/(.)\1{2,}/g,'$1$1');
  const re = new RegExp('(^|[^a-z])(' + RUDE.map(w => w.replace(/ /g,'\\s*')).join('|') + ')(e?s|ing|ed|er)?(?=$|[^a-z])');
  window.rude = s => { const n = norm(s), b = n.replace(/[^a-z ]/g,''); return re.test(n) || re.test(b) || re.test(b.replace(/(.)\1+/g,'$1')) };
})();

// TEST HUB banner
(function(){ const add = () => { if(document.getElementById('testHubBar')) return; const b = document.createElement('div'); b.id = 'testHubBar';
  b.textContent = 'TEST HUB · not the real one · nothing here is seen by the club';
  b.style.cssText = 'background:#D0653C;color:#fff;font:800 12px/1.2 Inter,system-ui,sans-serif;text-align:center;padding:calc(5px + env(safe-area-inset-top)) 8px 5px';
  document.body.prepend(b);
  const t = () => { if(!/^TEST · /.test(document.title)) document.title = 'TEST · ' + document.title };
  t(); new MutationObserver(t).observe(document.querySelector('title'), { childList: true }); };
  document.body ? add() : addEventListener('DOMContentLoaded', add); })();
