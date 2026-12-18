//Packages
import { DotField } from '@soromi/ui'

//Components
import { SoromiMark } from './soromi-mark'

//Constants
import { APP_VERSION } from '@/config'

//Types
import type { DotFieldPreset } from '@soromi/ui'

/** Falls from the top, brightest around the mark, and has run out by the name under it. */
const ABOUT_FIELD: DotFieldPreset = {
  reach: 0.66,
  rx: 0.55,
  ry: 0.85,
  drift: 0.16,
  speed: 0.35,
  gain: (t) => 1.05 + 0.12 * Math.sin(t * 1.2),
}

/**
 * Soromi's mark on a drifting field of dots, with its name and version: the top of About, in its
 * dialog and in Settings.
 */
export function AboutHero() {
  return (
    <div className="relative flex h-[196px] flex-col items-center justify-center gap-3 overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0">
        <DotField color="var(--soromi-accent)" {...ABOUT_FIELD} />
      </div>
      <div className="relative flex h-16 w-16 items-center justify-center rounded-[18px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-sidebar)] [box-shadow:var(--soromi-shadow-popover)]">
        <SoromiMark width={30} height={27} />
      </div>
      <div className="relative text-center">
        <div className="font-semibold text-[16px] text-[var(--soromi-text)]">Soromi</div>
        <div className="mt-0.5 text-[12px] text-[var(--soromi-text-faint)]">
          Version {APP_VERSION}
        </div>
      </div>
    </div>
  )
}
