//Packages
import { conversationAge, useClientStore, useTransport } from '@soromi/client'

//Components
import { SETTINGS_BUTTON, SettingsGroup, SettingsPage, SettingsRow } from '../layout'

//Config
import { PROVIDERS } from '@/config/providers'

//Types
import type { ProviderModels } from '@soromi/client'

/** "1M context", "272K context": a model's window, as a list says it. */
const contextLabel = (tokens: number): string =>
  tokens >= 1_000_000
    ? `${Math.round(tokens / 100_000) / 10}M context`
    : `${Math.round(tokens / 1000)}K context`

/** Where a provider's list came from, and how long ago. */
const sourceLabel = (catalog: ProviderModels, now: number): string =>
  catalog.listedBy && catalog.refreshedAt
    ? `Listed by ${catalog.listedBy}, ${conversationAge(catalog.refreshedAt, now)}.`
    : 'The list Soromi ships with. Refresh to get the newest from the agent.'

/**
 * The models each agent offers in the composer. Soromi ships with a list of its own; Refresh asks
 * the agents installed on this computer which models they offer now, so one released since shows
 * up without waiting for a Soromi update. Older models only Soromi lists stay at the end.
 */
export function ModelsSection() {
  const transport = useTransport()
  const models = useClientStore((s) => s.models)
  const refresh = useClientStore((s) => s.modelsRefresh)
  const setRefresh = useClientStore((s) => s.setModelsRefresh)
  const now = Math.floor(Date.now() / 1000)

  const start = () => {
    setRefresh({ running: true, failed: [] })
    transport.send({ type: 'refresh-models' })
  }

  return (
    <SettingsPage
      title="Models"
      description="The models each agent offers in the composer. Refresh to ask the agents installed on this computer, so a newly released model shows up."
      action={
        <button
          type="button"
          className={SETTINGS_BUTTON}
          disabled={refresh.running}
          onClick={start}
        >
          {refresh.running ? 'Refreshing…' : 'Refresh'}
        </button>
      }
    >
      {PROVIDERS.map((provider) => {
        const catalog = models[provider.value]
        if (!catalog) return null
        const failure = refresh.failed.find((one) => one.provider === provider.value)
        return (
          <SettingsGroup
            key={provider.value}
            label={provider.label}
            hint={sourceLabel(catalog, now)}
          >
            {failure && (
              <div className="px-4 py-3 text-[12.5px] text-[var(--soromi-amber-text)] leading-[1.5]">
                Couldn't refresh: {failure.message}
              </div>
            )}
            {catalog.models.map((model) => (
              <SettingsRow
                key={model.value ?? 'default'}
                title={
                  <span className="flex items-center gap-2">
                    {model.label}
                    {model.value && (
                      <span className="text-[11.5px] text-[var(--soromi-text-faint)] [font-family:var(--soromi-font-mono)]">
                        {model.value}
                      </span>
                    )}
                  </span>
                }
                description={model.description}
                control={
                  <span className="text-[12px] text-[var(--soromi-text-faint)]">
                    {contextLabel(model.contextLimit)}
                  </span>
                }
              />
            ))}
          </SettingsGroup>
        )
      })}
    </SettingsPage>
  )
}
