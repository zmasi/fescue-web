import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { AnnouncementDialog, AnnouncementHistory } from '@/app/(admin)/admin/components/push-announcements'
import { previewPush, recentPushActivity, sendPush } from '@/lib/push/actions'

vi.mock('@/lib/push/actions', () => ({ previewPush: vi.fn(), sendPush: vi.fn(), recentPushActivity: vi.fn() }))
const preview = { title: 'Bay closure', body: 'Bay 2 reopens at noon.', url: '/dashboard', members: 2, devices: 3, requestId: 'test' }

beforeEach(() => {
  vi.resetAllMocks()
  HTMLDialogElement.prototype.showModal = function() { this.open = true }
  HTMLDialogElement.prototype.close = function() { this.open = false }
})

it('requires a preview and explicit confirmation, and retries an uncertain send with the same request ID', async () => {
  vi.mocked(previewPush).mockResolvedValue({ data: preview })
  vi.mocked(sendPush).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    data: { members: 2, devices: 3, delivered: 2, failed: 1 },
  })
  const onSent = vi.fn()
  const user = userEvent.setup()
  render(<AnnouncementDialog event={null} onClose={vi.fn()} onSent={onSent} />)
  await user.type(screen.getByRole('textbox', { name: 'Title' }), preview.title)
  await user.type(screen.getByRole('textbox', { name: 'Short message' }), preview.body)
  await user.click(screen.getByRole('button', { name: 'Preview notification' }))
  expect(await screen.findByText('Send to 2 members?')).toBeInTheDocument()
  expect(screen.getByText('3 devices with notifications enabled.')).toBeInTheDocument()
  expect(sendPush).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Confirm send' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Confirm send' }))
  expect(await screen.findByRole('status')).toHaveTextContent('2 devices. 1 failed.')
  expect(onSent).toHaveBeenCalledOnce()
  expect(vi.mocked(sendPush).mock.calls).toEqual([[preview], [preview]])
})

it('shows totals and recent sends for the last seven days', async () => {
  vi.mocked(recentPushActivity).mockResolvedValue({ data: {
    sends: 1, delivered: 2, failed: 1, recent: [{
      ...preview, id: 'test', created_at: '2026-12-01T20:00:00Z', status: 'complete',
      delivered: 2, failed: 1, actor: 'Demo admin',
    }],
  } })
  render(<AnnouncementHistory version={0} onCompose={vi.fn()} />)
  expect(await screen.findByText('1 announcement in the last 7 days')).toBeInTheDocument()
  await userEvent.click(screen.getByText('Recent sends'))
  expect(screen.getByText('Bay closure')).toBeVisible()
  expect(screen.getByText(/Demo admin/)).toBeVisible()
})
