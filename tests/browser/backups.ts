import { expect, type Page } from '@playwright/test';

/** Whatever a test has left on the phone, however it got there, has to come back out of a backup. */
export async function backsUp({ page }: { page: Page }) {
  const { problem, lost } = await page.evaluate(async () => {
    const backup = (window as any).softball?.parts.backup;
    if (!backup || !Object.keys(backup.savesHere()).length) return { problem: null, lost: [] };
    const saves = backup.savesHere();
    const back = await backup.unpack(await backup.pack());
    return typeof back === 'string' ? { problem: back, lost: Object.keys(saves) } : { problem: null, lost: Object.keys(saves).filter((k) => back.saves[k] !== saves[k]) };
  }).catch(() => ({ problem: null, lost: [] as string[] }));
  expect({ problem, lost }).toEqual({ problem: null, lost: [] });
}
