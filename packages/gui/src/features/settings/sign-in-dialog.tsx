import { useState } from 'react'

//Packages
import { agentLabel, isSigningIn, loginKey, useClientStore, useTransport } from '@soromi/client'
import { Dialog, DialogContent, Spinner } from '@soromi/ui'

//Components
import { SETTINGS_BUTTON, SETTINGS_FIELD, SETTINGS_PRIMARY } from './layout'

//Icons
import CheckSvg from '@/assets/icons/check.svg?react'

//Utils
import { copyText, openExternal } from '@/lib/host'

//Types
import type { SignInStep } from '@soromi/protocol'

/** A login being signed in: an account's agent, and the folder the account keeps it in. */
export interface SignInTarget {
  account: string
  provider: string
  configDir: string
}

/**
 * Signs an account's agent in, that agent's own way: the daemon runs its sign-in command, and this
 * says what it asks of the person as it goes (a page to sign in on, a code to enter there or to
 * bring back). Closed, it carries on (one in the browser finishes by itself, and the account's row
 * says it is still going); Cancel stops it.
 */
export function SignInDialog({
  target,
  onClose,
}: {
  target: SignInTarget | null
  onClose: () => void
}) {
  const transport = useTransport()
  const step = useClientStore((s) =>
    target ? s.signIns[loginKey(target.provider, target.configDir)] : undefined,
  )
  const [code, setCode] = useState('')

  if (!target) return null
  const login = { provider: target.provider, configDir: target.configDir }
  const agent = agentLabel(target.provider)

  const close = () => {
    setCode('')
    onClose()
  }
  const cancel = () => {
    transport.send({ type: 'cancel-sign-in', ...login })
    close()
  }
  const sendCode = () => {
    if (!code.trim()) return
    transport.send({ type: 'sign-in-code', ...login, code: code.trim() })
    setCode('')
  }
  const restart = () => transport.send({ type: 'start-sign-in', ...login })

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent title={`Sign in to ${agent}`} className="max-w-md">
        <p className="-mt-2 text-[12.5px] text-[var(--soromi-text-faint)]">
          For the account <span className="text-[var(--soromi-text-dim)]">{target.account}</span>
        </p>
        <SignInBody
          step={step}
          agent={agent}
          code={code}
          onCode={setCode}
          onSend={sendCode}
          onRestart={restart}
        />
        <div className="flex justify-end">
          <button
            type="button"
            className={step?.state === 'done' ? SETTINGS_PRIMARY : SETTINGS_BUTTON}
            onClick={isSigningIn(step) ? cancel : close}
          >
            {isSigningIn(step) ? 'Cancel' : 'Done'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** What the sign-in asks for at its step. */
function SignInBody({
  step,
  agent,
  code,
  onCode,
  onSend,
  onRestart,
}: {
  step: SignInStep | undefined
  agent: string
  code: string
  onCode: (code: string) => void
  onSend: () => void
  onRestart: () => void
}) {
  if (!step || step.state === 'starting' || step.state === 'cancelled') {
    return <Waiting text={`Starting ${agent}'s sign-in…`} />
  }
  if (step.state === 'checking') return <Waiting text="Checking the code…" />
  if (step.state === 'done') {
    return (
      <div className="flex items-center gap-2.5 rounded-[10px] bg-[var(--soromi-accent-dim)] px-3.5 py-3 text-[13px] text-[var(--soromi-text)]">
        <CheckSvg width={16} height={16} className="flex-none text-[var(--soromi-accent)]" />
        Signed in. Its sessions can start now.
      </div>
    )
  }
  if (step.state === 'failed') {
    return (
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[13px] text-[var(--soromi-danger-soft)]">{step.message}</p>
        <div>
          <button type="button" className={SETTINGS_BUTTON} onClick={onRestart}>
            Try again
          </button>
        </div>
      </div>
    )
  }

  const openPage = () => openExternal(step.url)
  return (
    <div className="flex flex-col gap-3 text-[13px] text-[var(--soromi-text-dim)] leading-[1.5]">
      {step.code ? (
        <>
          <p className="m-0">Open {agent}'s sign-in page and enter this code there:</p>
          <div className="flex items-center gap-2">
            <span className="flex-1 rounded-[10px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-3.5 py-2.5 text-center font-semibold text-[18px] text-[var(--soromi-text)] tracking-[0.12em] [font-family:var(--soromi-font-mono)]">
              {step.code}
            </span>
            <button
              type="button"
              className={SETTINGS_BUTTON}
              onClick={() => step.code && copyText(step.code)}
            >
              Copy
            </button>
          </div>
          <div>
            <button type="button" className={SETTINGS_PRIMARY} onClick={openPage}>
              Open the sign-in page
            </button>
          </div>
          <p className="m-0 text-[12px] text-[var(--soromi-text-faint)]">
            This finishes by itself once you're signed in.
          </p>
        </>
      ) : step.opened ? (
        <>
          <p className="m-0">
            Your browser opened on {agent}'s sign-in page. Sign in there, and this finishes by
            itself.
          </p>
          {!step.paste && (
            <div>
              <button type="button" className={SETTINGS_BUTTON} onClick={openPage}>
                Open the page again
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="m-0">
            Sign in on {agent}'s page. It ends by showing a code: paste it here.
          </p>
          <div>
            <button type="button" className={SETTINGS_PRIMARY} onClick={openPage}>
              Open the sign-in page
            </button>
          </div>
        </>
      )}
      {step.paste && (
        <div className="flex flex-col gap-1.5">
          {step.opened && (
            <p className="m-0 text-[12px] text-[var(--soromi-text-faint)]">
              Signing in somewhere else?{' '}
              <button
                type="button"
                className="cursor-pointer appearance-none border-none bg-transparent p-0 text-[12px] text-[var(--soromi-accent)] hover:underline"
                onClick={openPage}
              >
                Open this page
              </button>{' '}
              instead, and paste the code it shows.
            </p>
          )}
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              onSend()
            }}
          >
            <input
              className={`${SETTINGS_FIELD} w-auto flex-1`}
              placeholder="Paste the code"
              value={code}
              onChange={(event) => onCode(event.target.value)}
            />
            <button type="submit" className={SETTINGS_BUTTON} disabled={!code.trim()}>
              Sign in
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2.5 py-1 text-[13px] text-[var(--soromi-text-dim)]">
      <Spinner size={16} className="text-[var(--soromi-text-faint)]" />
      {text}
    </div>
  )
}
