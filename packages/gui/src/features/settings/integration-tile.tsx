import { useEffect, useState } from 'react'

//Packages
import { type BrandHints, integrationApp, integrationBrand, integrationMark } from '@soromi/client'
import { cn } from '@soromi/ui'

//Utils
import { appIcon } from '@/lib/host'

//Icons (Simple Icons' marks, CC0, coloured by the tile; Context7's and Playwright's are their own)
import AsanaSvg from '@/assets/integrations/asana.svg?react'
import AtlassianSvg from '@/assets/integrations/atlassian.svg?react'
import BoxSvg from '@/assets/integrations/box.svg?react'
import ClaudeSvg from '@/assets/integrations/claude.svg?react'
import Context7Svg from '@/assets/integrations/context7.svg?react'
import FigmaSvg from '@/assets/integrations/figma.svg?react'
import FreecadSvg from '@/assets/integrations/freecad.svg?react'
import GithubSvg from '@/assets/integrations/github.svg?react'
import GmailSvg from '@/assets/integrations/gmail.svg?react'
import GodaddySvg from '@/assets/integrations/godaddy.svg?react'
import GoogleCalendarSvg from '@/assets/integrations/googlecalendar.svg?react'
import GoogleDocsSvg from '@/assets/integrations/googledocs.svg?react'
import GoogleDriveSvg from '@/assets/integrations/googledrive.svg?react'
import GoogleSheetsSvg from '@/assets/integrations/googlesheets.svg?react'
import GoogleSlidesSvg from '@/assets/integrations/googleslides.svg?react'
import HubspotSvg from '@/assets/integrations/hubspot.svg?react'
import IntercomSvg from '@/assets/integrations/intercom.svg?react'
import LinearSvg from '@/assets/integrations/linear.svg?react'
import MobilenextSvg from '@/assets/integrations/mobilenext.svg?react'
import MongodbSvg from '@/assets/integrations/mongodb.svg?react'
import NotionSvg from '@/assets/integrations/notion.svg?react'
import PlaywrightSvg from '@/assets/integrations/playwright.svg?react'
import PostgresqlSvg from '@/assets/integrations/postgresql.svg?react'
import RevylSvg from '@/assets/integrations/revyl.svg?react'
import SentrySvg from '@/assets/integrations/sentry.svg?react'
import SlackSvg from '@/assets/integrations/slack.svg?react'
import StripeSvg from '@/assets/integrations/stripe.svg?react'
import SupabaseSvg from '@/assets/integrations/supabase.svg?react'
import VercelSvg from '@/assets/integrations/vercel.svg?react'
import XeroSvg from '@/assets/integrations/xero.svg?react'

const ICONS: Record<string, typeof LinearSvg> = {
  asana: AsanaSvg,
  atlassian: AtlassianSvg,
  box: BoxSvg,
  claude: ClaudeSvg,
  context7: Context7Svg,
  figma: FigmaSvg,
  freecad: FreecadSvg,
  github: GithubSvg,
  gmail: GmailSvg,
  godaddy: GodaddySvg,
  googlecalendar: GoogleCalendarSvg,
  googledocs: GoogleDocsSvg,
  googledrive: GoogleDriveSvg,
  googlesheets: GoogleSheetsSvg,
  googleslides: GoogleSlidesSvg,
  hubspot: HubspotSvg,
  intercom: IntercomSvg,
  linear: LinearSvg,
  'mobile-mcp': MobilenextSvg,
  mobilenext: MobilenextSvg,
  mongodb: MongodbSvg,
  notion: NotionSvg,
  playwright: PlaywrightSvg,
  database: PostgresqlSvg,
  revyl: RevylSvg,
  sentry: SentrySvg,
  slack: SlackSvg,
  stripe: StripeSvg,
  supabase: SupabaseSvg,
  vercel: VercelSvg,
  xero: XeroSvg,
}
/** The marks that come in their own colours, so fill more of a neutral tile. */
const OWN_COLORS = ['context7', 'playwright']

/**
 * The tile that marks an integration: a known one's brand mark on its colour, whatever it was
 * named; the icon of the app it is part of; or else a neutral tile with its name's initials.
 */
export function IntegrationTile({
  item,
  size = 34,
  className,
}: {
  item: BrandHints
  size?: number
  className?: string
}) {
  const brand = integrationBrand(item)
  const Icon = brand ? ICONS[brand.id] : undefined
  const ownColors = brand !== undefined && OWN_COLORS.includes(brand.id)
  const picture = useAppIcon(brand ? undefined : integrationApp(item))
  if (picture) {
    return (
      <img
        src={picture}
        alt=""
        className={cn('flex-none object-contain', className)}
        style={{ width: size, height: size }}
      />
    )
  }
  const mark = Math.round(size * (ownColors ? 0.76 : 0.53))
  const tinted = brand !== undefined && !ownColors
  return (
    <span
      aria-hidden
      className={cn(
        'flex flex-none items-center justify-center rounded-[9px] font-bold',
        !tinted && 'bg-[var(--soromi-bg-hover)] text-[var(--soromi-text-dim)]',
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.37),
        ...(tinted ? { background: brand.color, color: brand.fg } : {}),
      }}
    >
      {Icon ? (
        <Icon width={mark} height={mark} fill={ownColors ? undefined : 'currentColor'} />
      ) : (
        integrationMark(item)
      )}
    </span>
  )
}

/** An app's icon, once the shell has given it; letters hold its place until then, and without. */
function useAppIcon(app: string | undefined): string | null {
  const [found, setFound] = useState<{ app: string; icon: string | null } | null>(null)
  useEffect(() => {
    if (!app) return
    let live = true
    appIcon(app).then((icon) => {
      if (live) setFound({ app, icon })
    })
    return () => {
      live = false
    }
  }, [app])
  return found && found.app === app ? found.icon : null
}
