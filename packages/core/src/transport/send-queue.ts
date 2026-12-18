import type { ClientMessage } from '@soromi/protocol'

/**
 * Keeps a message for when the link is up, if it is one worth sending late.
 *
 * Most are: a request made while the link was down is still wanted once it is back. Some are not.
 * What was typed into a terminal that could not be reached is not to turn up in it later, and a
 * check of the link that never left says nothing about the link that follows. A terminal's size is
 * only worth its latest: an earlier one waiting for the same terminal is replaced where it stands,
 * so it still goes ahead of the attach it was claimed for.
 */
export function holdForLater(queue: ClientMessage[], message: ClientMessage): void {
  if (message.type === 'input' || message.type === 'ping') return
  if (message.type === 'resize') {
    for (let at = queue.length - 1; at >= 0; at--) {
      const held = queue[at]
      // Past an attach, an earlier size belongs to that attach: this one is a new claim.
      if (held.type === 'attach' && held.session === message.session) break
      if (held.type === 'resize' && held.session === message.session) {
        queue[at] = message
        return
      }
    }
  }
  queue.push(message)
}
