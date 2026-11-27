import type { DemoScript } from '@x10/shared/demo';

const ELENA = 'demo-duty-manager';

export const script: DemoScript = {
  title: 'Valet Vault: flash-sale cart holds, adaptive timers, and Poisson oversell protection',
  persona: ELENA,
  scenes: [
    {
      id: 'hook',
      say: [
        'During a holiday flash sale, four hundred units look available to two thousand carts at once.',
        'Valet Vault draws your live inventory as a warm-lit oak-and-brass locker bank.',
        'Open cubbies hold free stock, latched brass doors run live countdown timers, and the barred cage underneath protects safety stock.',
      ],
      async run(h) {
        await h.goto('/', ELENA);
        await h.pause(3500);
      },
    },
    {
      id: 'lens',
      say: [
        'Each lens lights the locker crowns by a different risk signal.',
        'Switch to ATP headroom to see which columns are nearly empty, or back to oversell risk where the Poisson tail flags anything above twenty percent.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /ATP/ }));
        await h.pause(2800);
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Oversell/ }));
        await h.pause(2800);
      },
    },
    {
      id: 'today',
      say: [
        'Today ranks what needs attention right now: critical oversell probability, zero-ATP lockers, and phantom-demand hoarding.',
        'Clicking Solstice ANC Headphones focuses its locker column and shows a twenty-one point five percent oversell probability.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /oversell risk/ }).first());
        await h.pause(3200);
      },
    },
    {
      id: 'view-as',
      say: [
        'Switch View as to Ops lead and healthy lockers step back so only urgent columns stay bright.',
      ],
      async run(h) {
        await h.page.keyboard.press('Escape');
        await h.click(h.page.getByRole('radiogroup', { name: 'View as' }).getByRole('radio', { name: 'Ops lead' }));
        await h.pause(2600);
      },
    },
    {
      id: 'coat-check',
      say: [
        'In Coat check, holds are checked against channel ATP before a brass latch closes.',
        'Requesting more units than the channel ATP is refused immediately with the exact remaining ATP shown.',
        'A valid hold succeeds with an adaptive timer that shrinks automatically under heavy demand.',
      ],
      async run(h) {
        await h.goto('/coat-check?sku=VV-AU-01', ELENA);
        await h.fill(h.page.getByLabel('Customer ref'), 'cust-demo-1');
        await h.fill(h.page.getByLabel('Quantity'), '2');
        await h.click(h.page.getByTestId('place-hold-btn'));
        await h.pause(2500);
        await h.fill(h.page.getByLabel('Quantity'), '1');
        await h.click(h.page.getByTestId('place-hold-btn'));
        await h.pause(2500);
      },
    },
    {
      id: 'hook-plan',
      say: [
        'In Hook plan, safety stock comes from demand variability and lead time rather than guesswork.',
        'Solstice ANC Headphones with sigma zero point eight and a thirty-minute lead recommends eight units, while Merino Alpine Parka flags phantom demand at twelve percent yield.',
      ],
      async run(h) {
        await h.goto('/hook-plan', ELENA);
        await h.pause(3200);
      },
    },
    {
      id: 'close',
      say: [
        'Valet Vault: channel-aware ATP, adaptive hold timers, and oversell alerts before the last unit is promised twice.',
      ],
      async run(h) {
        await h.goto('/', ELENA);
        await h.pause(3000);
      },
    },
  ],
};
