// Shared behaviour of the consent fixtures. Each page wires its buttons to consentFixture.accept() / .reject().
// data-mode on the script tag:
//   compliant (default)  trackers only after "accept", or on later pages once consent=granted
//   ignore-reject        fires the Meta Pixel even after "reject"
//   buggy-next-page      checks that a choice exists, not which one: fires on the next page after "reject"
(() => {
  const mode = document.currentScript.dataset.mode || 'compliant';
  const consent = (document.cookie.match(/(?:^|; )consent=(\w+)/) || [])[1];
  const fire = () => {
    document.cookie = '_fbp=fb.1.1700000000.42; path=/';
    new Image().src = 'https://www.facebook.com/tr?id=123&ev=PageView';
  };
  const hideBanner = () => document.querySelectorAll('[data-banner]').forEach((el) => el.remove());

  if (consent === 'granted' || (mode === 'buggy-next-page' && consent)) fire();
  if (consent) document.addEventListener('DOMContentLoaded', hideBanner);

  window.consentFixture = {
    accept() {
      document.cookie = 'consent=granted; path=/';
      hideBanner();
      fire();
    },
    reject() {
      document.cookie = 'consent=denied; path=/';
      hideBanner();
      if (mode === 'ignore-reject') fire();
    },
  };
})();
