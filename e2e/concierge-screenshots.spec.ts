import { test, type Page, type BrowserContext } from '@playwright/test';
import { gotoPage } from './support/navigation';
import { chatMessage, mockConciergeMessages } from './support/concierge-stream';
import type { AIChatWidget, SendAIChatMessageData } from '@/types/ai-chat';
import path from 'node:path';

const SESSION_UUID = 'sess-uuid-screens';
const TRIP_ID = 9998;
const SCREENSHOT_DIR = '/tmp/tip-screenshots/feat/ai-chat-converse-v2';

const baseSession = {
  id: 1,
  user_id: 1,
  trip_id: TRIP_ID,
  status: 'ai',
  session_id: SESSION_UUID,
  schema_version: 1,
  last_message_at: new Date().toISOString(),
};

const baseTrip = {
  id: TRIP_ID,
  status: 'draft',
  current_trip_version_id: 1,
};

function tripVersion(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    trip_id: TRIP_ID,
    title: 'Paris Trip',
    start_date: null,
    end_date: null,
    adults: 0,
    kids: 0,
    plan: [],
    ...overrides,
  };
}

function outPath(name: string): string {
  return path.join(SCREENSHOT_DIR, name);
}

type MockChatResponse = {
  response: string;
  widgets?: AIChatWidget[];
  field_updated?: string[];
  assistant_message_id?: number;
  user_message_id?: number;
};

async function mockTripAndSession(
  context: BrowserContext,
  tripVersionRef: { current: ReturnType<typeof tripVersion> },
) {
  await context.route('**/api/ai-chat/sessions', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [{ session: baseSession, trip: baseTrip }],
      }),
    }),
  );
  await context.route(`**/api/trip/${TRIP_ID}*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      // GET /trip/{id} returns the TripWithActiveQuote bundle now, not bare Trip.
      body: JSON.stringify({ data: { trip: baseTrip, active_quote: null } }),
    }),
  );
  await context.route(`**/api/trip/${TRIP_ID}/current-version*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: tripVersionRef.current }),
    }),
  );
}

/** One send result: an assistant text reply (plus widgets) to a blank user row. */
function chatReply(
  ids: { user: number; assistant: number },
  r: Omit<MockChatResponse, 'assistant_message_id' | 'user_message_id'>,
): SendAIChatMessageData {
  return {
    user_message: chatMessage(TRIP_ID, { id: ids.user, content: '', role: 'user' }),
    assistant_message: chatMessage(TRIP_ID, {
      id: ids.assistant,
      content: r.response,
      role: 'assistant',
      widgets: r.widgets ?? [],
    }),
    trip: null,
    trip_version: null,
    field_updated: r.field_updated ?? [],
  };
}

async function mockChatSequence(context: BrowserContext, responses: MockChatResponse[]) {
  await mockConciergeMessages(context, TRIP_ID, {
    reply: (_body, call) => {
      const r = responses[Math.min(call - 1, responses.length - 1)];
      return chatReply(
        { user: r.user_message_id ?? 100 + call, assistant: r.assistant_message_id ?? 200 + call },
        r,
      );
    },
  });
}

async function openConcierge(page: Page) {
  await gotoPage(page, '/concierge');
  const input = page.getByPlaceholder(/ask your concierge/i);
  await input.waitFor({ state: 'visible', timeout: 15_000 });
}

test.describe('Concierge visual captures', () => {
  test.describe.configure({ mode: 'serial' });

  test('01 initial load', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: '' }) };
    await mockTripAndSession(context, tripRef);
    await mockChatSequence(context, [{ response: '' }]);

    await openConcierge(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: outPath('01-initial.png'), fullPage: false });
  });

  test('02 text sent (optimistic user bubble)', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: '' }) };
    await mockTripAndSession(context, tripRef);
    // Delay the assistant response so the optimistic user bubble is alone on screen
    await mockConciergeMessages(context, TRIP_ID, {
      reply: async (_body, call) => {
        if (call === 1) await new Promise((r) => setTimeout(r, 2500));
        return chatReply(
          { user: 100, assistant: 101 },
          { response: 'Sure! When would you like to travel?' },
        );
      },
    });

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Plan a trip to Paris');
    await input.press('Enter');
    await page.getByText('Plan a trip to Paris').waitFor({ timeout: 10_000 });
    // Brief pause so optimistic bubble + timestamp are rendered, before assistant response arrives
    await page.waitForTimeout(600);
    await page.screenshot({ path: outPath('02-text-sent.png'), fullPage: false });
  });

  test('03 assistant response with widget', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await mockTripAndSession(context, tripRef);
    await mockChatSequence(context, [
      {
        response: 'Sure! What kind of trip is this?',
        widgets: [
          {
            widget_type: 'option_selector',
            widget_id: 'opt-1',
            label: 'Pick a purpose',
            options: [
              { value: 'leisure', label: 'Leisure' },
              { value: 'business', label: 'Business' },
              { value: 'family', label: 'Family' },
            ],
          },
        ],
        field_updated: ['destination'],
      },
    ]);

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Plan a trip to Paris');
    await input.press('Enter');
    await page.getByTestId('option-leisure').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: outPath('03-assistant-widget.png'), fullPage: false });
  });

  test('04 widget click (optimistic Leisure bubble)', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await mockTripAndSession(context, tripRef);
    await mockConciergeMessages(context, TRIP_ID, {
      reply: async (_body, call) => {
        if (call === 1) {
          return chatReply(
            { user: 100, assistant: 101 },
            {
              response: 'Sure! What kind of trip is this?',
              widgets: [
                {
                  widget_type: 'option_selector',
                  widget_id: 'opt-1',
                  label: 'Pick a purpose',
                  options: [
                    { value: 'leisure', label: 'Leisure' },
                    { value: 'business', label: 'Business' },
                  ],
                },
              ],
              field_updated: ['destination'],
            },
          );
        }
        // Delay 2nd response so the optimistic "Leisure" user bubble is visible alone
        await new Promise((r) => setTimeout(r, 2500));
        return chatReply(
          { user: 102, assistant: 103 },
          { response: 'Got it. Leisure trip noted.', field_updated: ['purpose'] },
        );
      },
    });

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Plan a trip to Paris');
    await input.press('Enter');
    await page.getByTestId('option-leisure').waitFor({ timeout: 10_000 });
    await page.getByTestId('option-leisure').click();
    // Wait for the widget response badge to appear
    await page.getByTestId('widget-response-option-selector').waitFor({ timeout: 5000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: outPath('04-widget-click.png'), fullPage: false });
  });

  test('05 widget disabled after follow-up', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await mockTripAndSession(context, tripRef);
    await mockConciergeMessages(context, TRIP_ID, {
      reply: (_body, call) =>
        call === 1
          ? chatReply(
              { user: 100, assistant: 101 },
              {
                response: 'Sure! What kind of trip is this?',
                widgets: [
                  {
                    widget_type: 'option_selector',
                    widget_id: 'opt-1',
                    label: 'Pick a purpose',
                    options: [
                      { value: 'leisure', label: 'Leisure' },
                      { value: 'business', label: 'Business' },
                    ],
                  },
                ],
              },
            )
          : chatReply(
              { user: 102, assistant: 103 },
              { response: 'Got it. Leisure trip noted. Anything else to adjust?' },
            ),
    });

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Plan a trip to Paris');
    await input.press('Enter');
    await page.getByTestId('option-leisure').waitFor({ timeout: 10_000 });
    await page.getByTestId('option-leisure').click();
    // Wait for follow-up assistant message — at which point the first widget is no longer last
    await page.getByText('Got it. Leisure trip noted. Anything else to adjust?').waitFor({
      timeout: 10_000,
    });
    // Wait past the trip-row highlight (2s) so the row is back to neutral
    await page.waitForTimeout(2400);
    await page.screenshot({ path: outPath('05-widget-disabled.png'), fullPage: false });
  });

  test('06 trip panel mid-highlight', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await context.route('**/api/ai-chat/sessions', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [{ session: baseSession, trip: baseTrip }],
        }),
      }),
    );
    await context.route(`**/api/trip/${TRIP_ID}*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        // GET /trip/{id} returns the TripWithActiveQuote bundle now, not bare Trip.
        body: JSON.stringify({ data: { trip: baseTrip, active_quote: null } }),
      }),
    );
    await context.route(`**/api/trip/${TRIP_ID}/current-version*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: tripRef.current }),
      }),
    );
    await mockConciergeMessages(context, TRIP_ID, {
      reply: () => {
        // Update trip on this call so TripDetailPanel refetches with new purpose
        tripRef.current = tripVersion({ title: 'Paris Trip', summary: 'Leisure' });
        return chatReply(
          { user: 100, assistant: 101 },
          { response: 'Got it. Leisure trip noted.', field_updated: ['plan'] },
        );
      },
    });

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('It is a leisure trip');
    await input.press('Enter');
    // Wait for summary row to be highlighted, then snap mid-animation
    const summaryRow = page.getByTestId('trip-row-summary');
    await summaryRow.waitFor({ timeout: 10_000 });
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="trip-row-summary"]');
        return !!el && el.className.includes('bg-amber-100');
      },
      null,
      { timeout: 5000 },
    );
    // ~halfway through the 2s highlight window
    await page.waitForTimeout(700);
    await page.screenshot({ path: outPath('06-trip-highlight.png'), fullPage: false });
  });

  test('07 multiple widget types in one response', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await mockTripAndSession(context, tripRef);
    await mockChatSequence(context, [
      {
        response: 'Here are a few things I need from you:',
        widgets: [
          {
            widget_type: 'date_range_picker',
            widget_id: 'dates-1',
            min_date: null,
            max_date: null,
          },
          {
            widget_type: 'number_stepper',
            widget_id: 'travelers-1',
            fields: [
              { key: 'adults', label: 'Adults', min: 1, max: 10, default: 2 },
              { key: 'kids', label: 'Kids', min: 0, max: 10, default: 0 },
            ],
          },
          {
            widget_type: 'hotel_carousel',
            widget_id: 'hotels-1',
            hotels: [
              { id: 1, name: 'Ritz Paris', image_url: null, overview: null, benefits: [] },
              {
                id: 2,
                name: 'Four Seasons George V',
                image_url: null,
                overview: null,
                benefits: [],
              },
              { id: 3, name: 'Bvlgari Paris', image_url: null, overview: null, benefits: [] },
            ],
          },
        ],
      },
    ]);

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Help me plan Paris');
    await input.press('Enter');
    await page.getByTestId('hotel-card-1').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: outPath('07-multi-widgets.png'), fullPage: false });
  });

  test('08 multi-bubble timestamps', async ({ page, context }) => {
    const tripRef = { current: tripVersion({ title: 'Paris Trip' }) };
    await mockTripAndSession(context, tripRef);
    await mockConciergeMessages(context, TRIP_ID, {
      reply: (_body, call) =>
        call === 1
          ? chatReply(
              { user: 100, assistant: 101 },
              { response: 'Lovely choice. Paris is wonderful in spring.' },
            )
          : chatReply({ user: 102, assistant: 103 }, { response: 'Got it — two adults it is.' }),
    });

    await openConcierge(page);
    const input = page.getByPlaceholder(/ask your concierge/i);
    await input.fill('Plan a trip to Paris');
    await input.press('Enter');
    await page.getByText('Lovely choice. Paris is wonderful in spring.').waitFor({
      timeout: 10_000,
    });
    await input.fill('We are two adults');
    await input.press('Enter');
    await page.getByText('Got it — two adults it is.').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: outPath('08-timestamps.png'), fullPage: false });
  });
});
