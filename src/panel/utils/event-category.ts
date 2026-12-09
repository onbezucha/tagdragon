// ─── EVENT TYPE CATEGORY ──────────────────────────────────────────────────────

/**
 * Determine the event type category for a given event name / decoded params.
 * Returns 'page', 'interact', 'identity', or null if no classification applies.
 *
 * Used to render colored type-indicator badges in the decoded tab.
 */
export function getEventTypeCategory(
  eventName: string | undefined,
  decoded: Record<string, string | undefined>
): 'page' | 'interact' | 'identity' | null {
  if (!eventName) return null;
  const lower = eventName.toLowerCase();

  // Page view events
  const pagePatterns = [
    'page_view',
    'pageview',
    'screen_view',
    'view_item',
    'view_item_list',
    'view_search_results',
    'view_cart',
    'view_promotion',
  ];
  if (pagePatterns.some((p) => lower.includes(p))) {
    return 'page';
  }

  // Interaction events
  const interactPatterns = [
    'click',
    'scroll',
    'search',
    'video',
    'play',
    'pause',
    'complete',
    'submit',
    'select_content',
    'add_to_cart',
    'remove_from_cart',
    'begin_checkout',
    'purchase',
    'refund',
    'add_payment_info',
    'add_shipping_info',
  ];
  if (interactPatterns.some((p) => lower.includes(p))) {
    return 'interact';
  }

  // Identity events
  const identityPatterns = [
    'login',
    'sign_up',
    'sign_in',
    'register',
    'identify',
    'user_id',
    'set_user_id',
    'auth',
  ];
  if (identityPatterns.some((p) => lower.includes(p))) {
    return 'identity';
  }

  // Check decoded params for user ID presence (identity signal)
  const userIdKeys = ['user_id', 'uid', 'customer_id', 'email'];
  if (userIdKeys.some((k) => k in decoded && decoded[k])) {
    return 'identity';
  }

  return null;
}
