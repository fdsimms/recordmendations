/** Where on an album's page a link can open it: its player, your own take, what others thought, or the comments. */
export type RecSpot = 'player' | 'take' | 'said' | 'talk';

/**
 * The path to an album's page. Say where the link is going whenever it's for one part of the page:
 * the player is a full screen down on a phone, and the comments are further still, so a link without
 * `at` opens on the cover and looks like it did nothing. A notification sends the same paths.
 */
export const recPath = (id: string, at?: RecSpot): `/rec/${string}` => (at ? `/rec/${id}?at=${at}` : `/rec/${id}`);
