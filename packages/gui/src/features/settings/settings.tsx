import { useState } from 'react'

//Components
import { OverlayNav, OverlayNavItem, OverlayShell } from '@/shared/overlay-shell'
import {
  NavAboutIcon,
  NavAccountsIcon,
  NavAppearanceIcon,
  NavBrowserIcon,
  NavModelsIcon,
  NavNotificationsIcon,
  NavRemoteIcon,
  NavReviewIcon,
} from './nav-icons'
import { AboutSection } from './sections/about'
import { AccountsSection } from './sections/accounts'
import { AppearanceSection } from './sections/appearance'
import { BrowserSection } from './sections/browser'
import { ReviewSection } from './sections/review'
import { ModelsSection } from './sections/models'
import { NotificationsSection } from './sections/notifications'
import { RemoteSettings } from './remote-settings'

type SettingsSection =
  | 'accounts'
  | 'models'
  | 'appearance'
  | 'notifications'
  | 'browser'
  | 'review'
  | 'remote'
  | 'about'

/**
 * Settings overlay: a left nav whose items switch the content to their own pane. Each pane is its own
 * component (see `./sections/*`), so only the active section renders.
 */
export function Settings() {
  const [section, setSection] = useState<SettingsSection>('accounts')

  return (
    <OverlayShell
      title="Settings"
      nav={
        <OverlayNav label="Settings">
          <OverlayNavItem
            icon={<NavAccountsIcon />}
            label="Accounts"
            active={section === 'accounts'}
            onClick={() => setSection('accounts')}
          />
          <OverlayNavItem
            icon={<NavModelsIcon />}
            label="Models"
            active={section === 'models'}
            onClick={() => setSection('models')}
          />
          <OverlayNavItem
            icon={<NavAppearanceIcon />}
            label="Appearance"
            active={section === 'appearance'}
            onClick={() => setSection('appearance')}
          />
          <OverlayNavItem
            icon={<NavNotificationsIcon />}
            label="Notifications"
            active={section === 'notifications'}
            onClick={() => setSection('notifications')}
          />
          <OverlayNavItem
            icon={<NavBrowserIcon />}
            label="Browser"
            active={section === 'browser'}
            onClick={() => setSection('browser')}
          />
          <OverlayNavItem
            icon={<NavReviewIcon />}
            label="Code review"
            active={section === 'review'}
            onClick={() => setSection('review')}
          />
          <OverlayNavItem
            icon={<NavRemoteIcon />}
            label="Remote"
            active={section === 'remote'}
            onClick={() => setSection('remote')}
          />
          <OverlayNavItem
            icon={<NavAboutIcon />}
            label="About"
            active={section === 'about'}
            onClick={() => setSection('about')}
          />
        </OverlayNav>
      }
    >
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[680px] px-8 pt-10 pb-24">
          {section === 'accounts' && <AccountsSection />}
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
