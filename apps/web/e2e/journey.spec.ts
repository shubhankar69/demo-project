import { expect, test } from '@playwright/test';

/**
 * The journeys a user takes, driven through a real browser.
 *
 * Every request goes to the aggregator on `:3000` with a real
 * `Authorization: Bearer` header, exactly as the browser sends it.
 */

const PASSWORD = 'Password123!';

/** Signs in through the UI and waits for the dashboard. */
async function signIn(
  page: import('@playwright/test').Page,
  email = 'dana@example.com',
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /^Hello,/ })).toBeVisible();
}

/** Takes a payment through the form. */
async function pay(
  page: import('@playwright/test').Page,
  amount: string,
  cardNumber: string,
): Promise<void> {
  await page.getByLabel('Amount').fill(amount);
  await page.getByLabel('Card number').fill(cardNumber);
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
}

test('signs in and lands on the dashboard', async ({ page }) => {
  await signIn(page);

  await expect(page.getByRole('heading', { name: 'Account summary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
  await expect(page.getByText('Dana Customer (customer)')).toBeVisible();
});

test('refuses a wrong password without saying which half was wrong', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('dana@example.com');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText(/email or password is incorrect/i)).toBeVisible();
});

test('refuses a suspended account', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('suspended@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText(/account is suspended/i)).toBeVisible();
});

test('takes a payment and shows the result', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'New payment' }).click();
  await expect(page.getByRole('heading', { name: 'Take a payment' })).toBeVisible();

  await pay(page, '25.99', '4242424242424242');

  await expect(page.getByText('Payment succeeded')).toBeVisible();
  await expect(page.getByText('$25.99')).toBeVisible();
  await expect(page.getByText('visa ····4242')).toBeVisible();
});

test('shows the decline when the card is refused', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'New payment' }).click();
  await pay(page, '10.00', '4000000000000002');

  await expect(page.getByText('Payment declined')).toBeVisible();
  await expect(page.getByText(/card was declined/i)).toBeVisible();
});

test('refuses a card number that fails the check, without calling the network', async ({
  page,
}) => {
  const charges: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/v1/payment_intents')) charges.push(request.url());
  });

  await signIn(page);
  await page.getByRole('link', { name: 'New payment' }).click();

  await page.getByLabel('Amount').fill('10.00');
  await page.getByLabel('Card number').fill('1234');
  await page.getByRole('button', { name: 'Pay', exact: true }).click();

  await expect(page.getByText(/valid card number/i)).toBeVisible();
  expect(charges).toHaveLength(0);
});

test('lists the history and opens the event trail', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'History' }).click();

  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByText('Monthly premium').first()).toBeVisible();

  await page.getByRole('button', { name: /Detail/ }).first().click();

  await expect(page.getByRole('heading', { name: 'Transaction detail' })).toBeVisible();
  await expect(page.getByText('Event trail')).toBeVisible();
  await expect(page.getByText('payment_started')).toBeVisible();
});

test('pages through the history', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByText('Page 1')).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByText('Page 2')).toBeVisible();
});

test('closes the event trail on Escape and returns the focus to the row', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'History' }).click();
  const detail = page.getByRole('button', { name: /Detail/ }).first();
  await detail.click();

  await expect(page.getByRole('heading', { name: 'Transaction detail' })).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('heading', { name: 'Transaction detail' })).toBeHidden();
  await expect(detail).toBeFocused();
});
