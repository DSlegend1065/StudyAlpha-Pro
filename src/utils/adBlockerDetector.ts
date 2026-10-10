/**
 * Secret AI Ad Blocker Detection Engine for Study Alpha Pro
 * Detects uBlock Origin, AdBlock Plus, Brave Shields, AdGuard, DNS blockers,
 * and browser ad-blocking extensions.
 */

export interface AdBlockerCheckResult {
  isBlocked: boolean;
  reason?: 'script_failed' | 'dom_hidden' | 'network_blocked';
}

/**
 * Performs comprehensive detection of ad blockers
 */
export async function detectAdBlocker(): Promise<AdBlockerCheckResult> {
  try {
    // 1. Check DOM Bait Element (AdBlockers apply css display:none !important or zero dimensions to bait selectors)
    const bait = document.createElement('div');
    bait.className = 'adsbygoogle ad-banner ad-unit pub_300x250 ad-placement google-ad';
    bait.style.cssText = 'width: 1px !important; height: 1px !important; position: absolute !important; left: -9999px !important; top: -9999px !important;';
    bait.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bait);

    // Give DOM a frame to compute styles
    await new Promise((r) => setTimeout(r, 100));

    const computedStyle = window.getComputedStyle(bait);
    const isDomBlocked =
      computedStyle.display === 'none' ||
      computedStyle.visibility === 'hidden' ||
      computedStyle.height === '0px' ||
      bait.offsetHeight === 0;

    document.body.removeChild(bait);

    if (isDomBlocked) {
      return { isBlocked: true, reason: 'dom_hidden' };
    }

    // 2. Check if AdSense script object is blocked or unavailable
    if (typeof window !== 'undefined') {
      // @ts-ignore
      if (window.adsbygoogle && window.adsbygoogle.loaded === false) {
        return { isBlocked: true, reason: 'script_failed' };
      }
    }

    // 3. Canary fetch to Google AdSense script url
    try {
      const canaryUrl = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8507188004147251';
      const response = await fetch(canaryUrl, {
        method: 'HEAD',
        mode: 'no-cors',
        cache: 'no-store'
      });
      // If network fetch fails due to ERR_BLOCKED_BY_CLIENT, it will throw in catch block
    } catch (networkErr) {
      // Network fetch aborted or blocked by client extension
      return { isBlocked: true, reason: 'network_blocked' };
    }

    return { isBlocked: false };
  } catch (err) {
    // Default safe fallback if detection encounters unexpected DOM error
    return { isBlocked: false };
  }
}
