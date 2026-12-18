import { useEffect, useState } from 'react'

//Packages
import { useTransport } from '@soromi/client'

//Components
import { OverlayNav, OverlayNavItem, OverlayShell } from '@/shared/overlay-shell'
import {
  NavAboutIcon,
  NavAccountsIcon,
  NavAppearanceIcon,
  NavBrowserIcon,
  NavIntegrationsIcon,
  NavModelsIcon,
  NavNotificationsIcon,
  NavRemoteIcon,
  NavReviewIcon,
} from './nav-icons'
import { RemoteSettings } from './remote-settings'
import { AboutSection } from './sections/about'
import { AccountsSection } from './sections/accounts'
import { AppearanceSection } from './sections/appearance'
import { BrowserSection } from './sections/browser'
import { IntegrationsSection } from './sections/integrations'
import { ModelsSection } from './sections/models'
import { NotificationsSection } from './sections/notifications'
import { ReviewSection } from './sections/review'

//Types
import type { SettingsSection, SettingsTarget } from '@/stores/app-store'

const NAV: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: 'accounts', label: 'Accounts', icon: <NavAccountsIcon /> },
  { id: 'integrations', label: 'Integrations', icon: <NavIntegrationsIcon /> },
  { id: 'models', label: 'Models', icon: <NavModelsIcon /> },
  { id: 'appearance', label: 'Appearance', icon: <NavAppearanceIcon /> },
  { id: 'notifications', label: 'Notifications', icon: <NavNotificationsIcon /> },
  { id: 'browser', label: 'Browser', icon: <NavBrowserIcon /> },
  { id: 'review', label: 'Code review', icon: <NavReviewIcon /> },
  { id: 'remote', label: 'Remote', icon: <NavRemoteIcon /> },
  { id: 'about', label: 'About', icon: <NavAboutIcon /> },
]

/**
 * Settings overlay: a left nav whose items switch the content to their own pane. Each pane is its own
 * component (see `./sections/*`), so only the active section renders. `at` is where it opens; from
 * there a pane can go to a place in another (an account's integration, say).
 */
export function Settings({ at }: { at?: SettingsTarget }) {
  const transport = useTransport()
  const [target, setTarget] = useState<SettingsTarget>(at ?? { section: 'accounts' })
  const section = target.section

  useEffect(() => {
    transport.send({ type: 'list-accounts' })
  }, [transport])

  return (
    <OverlayShell
      title="Settings"
      nav={
        <OverlayNav label="Settings">
          {NAV.map((item) => (
            <OverlayNavItem
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={section === item.id}
              onClick={() => setTarget({ section: item.id })}
            />
          ))}
        </OverlayNav>
      }
    >
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[894px] px-8 pt-14 pb-24">
          {section === 'accounts' && <AccountsSection at={target} onGo={setTarget} />}
          {section === 'integrations' && <IntegrationsSection at={target} onGo={setTarget} />}
          {section === 'models' && <ModelsSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'browser' && <BrowserSection />}
          {section === 'review' && <ReviewSection />}
          {section === 'remote' && <RemoteSettings />}
          {section === 'about' && <AboutSection />}
        </div>
      </div>
    </OverlayShell>
  )
}
