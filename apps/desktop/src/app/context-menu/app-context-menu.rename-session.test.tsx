import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SessionActionsMenu } from '@/app/chat/sidebar/session-actions-menu'

import { AppContextMenu } from './app-context-menu'
import { $contextMenu } from './store'

// End-to-end over the real rename-session dialog: the session row's kebab
// opens the dialog, and the dialog's own <input> then gets a text selection
// and an app context menu. The generic dialog harness in
// app-context-menu.test.tsx proves the mechanism; this proves the catalog's
// rename dialog (Radix Dialog + kit Input) is actually on the keep-focus path.

vi.mock('@/hermes', () => ({
  renameSession: vi.fn(() => Promise.resolve({ ok: true, title: 'renamed' })),
  setApiRequestProfile: vi.fn(),
  setSessionUnreadRemote: vi.fn(() => Promise.resolve({ ok: true }))
}))

const desktopWindow = window as unknown as { hermesDesktop?: Window['hermesDesktop'] }

function installBridge() {
  desktopWindow.hermesDesktop = {
    openExternal: vi.fn().mockResolvedValue(undefined),
    writeClipboard: vi.fn().mockResolvedValue(true)
  } as unknown as Window['hermesDesktop']
}

function mountRenameFlow() {
  return render(
    <MemoryRouter>
      <AppContextMenu />
      <SessionActionsMenu profile="personal" sessionId="s1" title="weekly review notes">
        <button aria-label="Session actions" type="button">
          ⋮
        </button>
      </SessionActionsMenu>
    </MemoryRouter>
  )
}

async function openRenameDialog() {
  const trigger = screen.getByRole('button', { name: 'Session actions' })

  // Radix opens on pointerdown; fire the full mouse sequence a real click makes.
  fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' })
  fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse' })
  fireEvent.click(trigger)

  const rename = await screen.findByRole('menuitem', { name: /rename/i })

  fireEvent.click(rename)

  const dialog = await screen.findByRole('dialog')
  const input = within(dialog).getByRole('textbox') as HTMLInputElement

  // The dialog autofocus is deferred a tick; selection needs the field focused.
  // eslint-disable-next-line no-restricted-globals -- asserting real focus requires the live document
  await waitFor(() => expect(document.activeElement).toBe(input))
  input.setSelectionRange(0, 7)

  return { dialog, input }
}

afterEach(() => {
  $contextMenu.set(null)
  cleanup()
  vi.clearAllMocks()
  // eslint-disable-next-line no-restricted-globals -- reset the live document between tests
  document.body.innerHTML = ''
  delete desktopWindow.hermesDesktop
})

describe('AppContextMenu over the rename-session dialog', () => {
  it('keeps the rename input focused and selected while the menu is open', async () => {
    installBridge()
    mountRenameFlow()

    const { input } = await openRenameDialog()

    fireEvent.contextMenu(input)

    await screen.findByText('Select all')
    expect(screen.getByRole('menu')).toBeTruthy()
    // eslint-disable-next-line no-restricted-globals -- asserting real focus requires the live document
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(7)
    expect(input.getAttribute('data-context-menu-keep-focus')).toBe('')
  })

  it('closes the menu on Escape without closing the rename dialog or dropping the selection', async () => {
    installBridge()
    mountRenameFlow()

    const { input } = await openRenameDialog()

    fireEvent.contextMenu(input)
    await screen.findByText('Select all')

    fireEvent.keyDown(input, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByText('Select all')).toBeNull())
    // The dialog's own Escape handler must not run: the menu owns the key.
    expect(screen.getByRole('dialog')).toBeTruthy()
    // eslint-disable-next-line no-restricted-globals -- asserting real focus requires the live document
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(7)
    expect(input.hasAttribute('data-context-menu-keep-focus')).toBe(false)
  })

  it('hands focus back to the rename input after a menu verb closes the menu', async () => {
    installBridge()
    mountRenameFlow()

    const { input } = await openRenameDialog()

    fireEvent.contextMenu(input)

    fireEvent.click(await screen.findByText('Select all'))

    // Select all closes the menu, then focuses and selects on the next frame.
    await waitFor(() => expect(screen.queryByText('Select all')).toBeNull())
    await waitFor(() => expect(input.selectionEnd).toBe('weekly review notes'.length))
    // eslint-disable-next-line no-restricted-globals -- asserting real focus requires the live document
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
  })
})
