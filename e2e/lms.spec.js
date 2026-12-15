import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const state = JSON.parse(await readFile('e2e/.state.json', 'utf8'))

async function login(page, loginId) {
  await page.goto('/')
  await page.locator('#loginId').fill(loginId)
  await page.locator('#password').fill(state.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
}

test('student completes the assigned-course and objective-assessment journey', async ({ page }) => {
  await login(page, state.student.username)
  await expect(page).toHaveURL(/\/lms$/)
  await expect(page.getByRole('heading', { name: state.course.title, exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Open course' }).click()
  await expect(page.getByRole('heading', { name: 'Learning materials', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mark complete' }).first().click()
  await expect(page.getByRole('button', { name: 'Completed' }).first()).toBeVisible()
  await page.goto('/lms/assessments')
  await expect(page.getByText(state.assessment.title)).toBeVisible()
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: state.assessment.title, exact: true }) }).getByRole('button', { name: 'Start / Resume' }).click()
  await expect(page.getByText('Browser question')).toBeVisible()
  await page.getByLabel('Correct').check()
  await page.getByRole('button', { name: 'Save answer' }).click()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Submit' }).click()
  await expect(page).toHaveURL(/\/lms\/results$/)
  await expect(page.getByText('No released results yet.')).toBeVisible()
  await page.goto('/lms/updates')
  await expect(page.getByText('Browser announcement')).toBeVisible()
  await page.getByRole('button', { name: 'Calendar' }).click()
  await expect(page.getByText('Browser calendar event').first()).toBeVisible()
  await page.goto('/lms')
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/lms')
  await expect(page).toHaveURL(/\/$/)
})

test('unassigned student cannot open another student assignment', async ({ page }) => {
  await login(page, state.unassigned.username)
  await expect(page).toHaveURL(/\/lms$/)
  await page.goto(`/lms/courses/${state.assignment.id}`)
  await expect(page.getByRole('heading', { name: 'Course unavailable' })).toBeVisible()
})

test('teacher accesses only their LMS workspace and can manage a calendar event', async ({ page }) => {
  const eventTitle = `Browser-created teacher event ${state.teacher.id}`
  await login(page, state.teacher.email)
  await expect(page).toHaveURL(/\/teacher\/dashboard$/)
  await page.goto('/teacher/lms')
  await expect(page.getByRole('heading', { name: 'Course management' })).toBeVisible()
  await expect(page.getByRole('cell', { name: state.course.title, exact: true })).toBeVisible()
  await page.goto('/teacher/lms/calendar')
  await page.getByLabel('Title').fill(eventTitle)
  await page.getByLabel('Starts').fill('2026-12-16T10:00')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByRole('button', { name: new RegExp(eventTitle) })).toBeVisible()
  await page.getByRole('button', { name: 'Agenda' }).click()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('article').filter({ hasText: eventTitle }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(eventTitle, { exact: true })).toHaveCount(0)
  await page.goto('/teacher/lms')
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/$/)
})
