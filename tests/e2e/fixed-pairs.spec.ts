import { expect, test } from '@playwright/test';

test.describe('Domino Tournament Manager — Fixed Pairs Phase 1 E2E (ES)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app/?lang=es');
    await page.evaluate(async () => {
      window.localStorage.clear();
      if ('indexedDB' in window && typeof window.indexedDB.databases === 'function') {
        const dbs = await window.indexedDB.databases();
        await Promise.all(
          dbs
            .map((db) => db.name)
            .filter((name): name is string => Boolean(name))
            .map(
              (name) =>
                new Promise<void>((resolve) => {
                  const req = window.indexedDB.deleteDatabase(name);
                  req.onsuccess = () => resolve();
                  req.onerror = () => resolve();
                  req.onblocked = () => resolve();
                })
            )
        );
      }
    });
    await page.reload();
  });

  test('runs complete 4-pair manual Round Robin E2E with strict validation, time draw, mobile 320-430px 0-overflow, persistence, PDF download, and History reopen', async ({
    page
  }) => {
    await page.goto('/app/?lang=es&demo=1');

    // 1. Select Fixed Pairs -> Manual pairs and create draft
    await page.getByRole('radio', { name: 'Por parejas', exact: true }).click();
    await page.getByRole('radio', { name: /Parejas predefinidas/i }).click();
    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Copa Parejas E2E');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    // 2. Register 4 pairs in bulk
    await page.getByRole('button', { name: 'Pegar lista de parejas', exact: true }).click();
    await page
      .getByLabel('Pegar lista de parejas')
      .fill('José / Pedro\nLuis / Carlos\nMiguel / Ramón\nAna / María');
    await page.getByRole('button', { name: 'Agregar parejas en bloque' }).click();
    await expect(page.getByRole('heading', { name: /Parejas \(4\)/i })).toBeVisible();

    // 3. Preview: verify Round Robin selected, Swiss available (4 pairs), Elimination disabled, 6 matches
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('button', { name: /Sistema suizo/i })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Eliminación directa/i })).toBeDisabled();
    await expect(page.getByText(/6 enfrentamientos/i).first()).toBeVisible();

    // 4. Confirm and start tournament
    await page.getByRole('button', { name: 'Comenzar torneo' }).click();
    await expect(page.getByRole('button', { name: 'Mesas y resultados' })).toBeVisible();

    // 5. Strict score validation check on Match 1, then record time draw & remaining 5 matches
    for (let round = 1; round <= 3; round += 1) {
      await expect(page.getByText(new RegExp(`Jornada ${round}\\s*·`))).toBeVisible();
      const recordButtons = page.getByRole('button', { name: 'Anotar puntos', exact: true });
      await expect(recordButtons).toHaveCount(2);

      for (let m = 0; m < 2; m += 1) {
        await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
        await expect(page.getByRole('dialog')).toBeVisible();

        if (round === 1 && m === 0) {
          // Verify strict validation blocks sub-target score (90-70) under target_score
          await page.locator('#score-pair-a').fill('90');
          await page.locator('#score-pair-b').fill('70');
          await expect(page.locator('#score-validation-error')).toBeVisible();
          await expect(page.getByRole('button', { name: 'Confirmar resultado' })).toBeDisabled();

          // Switch to time_expired and submit an official draw (65-65)
          await page.locator('form select').selectOption('time_expired');
          await page.locator('#score-pair-a').fill('65');
          await page.locator('#score-pair-b').fill('65');
          await page.getByRole('button', { name: 'Confirmar resultado' }).click();
        } else {
          await page.locator('#score-pair-a').fill('105');
          await page.locator('#score-pair-b').fill('70');
          await page.getByRole('button', { name: 'Confirmar resultado' }).click();
        }
        await expect(page.getByRole('dialog')).toBeHidden();
      }

      if (round < 3) {
        await page.getByRole('button', { name: 'Siguiente ronda' }).click();
      } else {
        await page.getByRole('button', { name: 'Finalizar torneo' }).click();
      }
    }

    // 6. Verify Completed screen shows Pareja campeona and never Campeón Individual
    await expect(page.getByText(/🏆 Pareja campeona/i)).toBeVisible();
    await expect(page.getByText(/Campeón Individual/i)).toHaveCount(0);

    // 7. Verify 0 px horizontal overflow at 320, 375, 393, and 430 px mobile widths
    for (const width of [320, 375, 393, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Expected <= 0 horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // 8. Reset viewport, test PDF download
    await page.setViewportSize({ width: 1280, height: 800 });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar reporte PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);

    // 9. Reload page, verify persistence in History & reopen cleanly
    await page.reload();
    await expect(page.getByText('Copa Parejas E2E')).toBeVisible();
    await expect(page.getByText(/Pareja campeona:/i)).toBeVisible();

    await page.getByRole('button', { name: 'Ver resumen' }).first().click();
    await expect(page.getByText(/🏆 Pareja campeona/i)).toBeVisible();
    await expect(page.getByText(/Campeón Individual/i)).toHaveCount(0);
  });

  test('persists seeded random draw across reload without automatic reshuffling and locks pairs on start', async ({
    page
  }) => {
    await page.goto('/app/?lang=es');

    await page.getByRole('radio', { name: 'Por parejas', exact: true }).click();
    await page.getByRole('radio', { name: /Sorteo aleatorio/i }).click();
    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Torneo Sorteo E2E');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    await page.getByRole('button', { name: 'Pegar lista', exact: true }).click();
    await page.getByLabel('Pegar lista de jugadores').fill('Ana\nBeto\nCarlos\nDiana');
    await page.getByRole('button', { name: 'Agregar lista' }).click();

    await page.getByRole('button', { name: 'Sortear parejas' }).click();
    await expect(page.getByText(/Resultado del sorteo \(2 parejas\)/i)).toBeVisible();

    const pairPreviewItems = page.locator('span').filter({ hasText: /^.+ \/ .+$/ });
    const drawnPairText = await pairPreviewItems.first().innerText();
    const drawnPairSecondText = await pairPreviewItems.nth(1).innerText();

    // Reload page and reopen draft: drawn pairs must remain identical (no auto-reshuffle)
    await page.reload();
    await expect(page.getByText('Torneo Sorteo E2E')).toBeVisible();
    await page.getByRole('button', { name: 'Abrir' }).first().click();

    await expect(page.getByText(/Resultado del sorteo \(2 parejas\)/i)).toBeVisible();
    expect(await pairPreviewItems.first().innerText()).toBe(drawnPairText);
    expect(await pairPreviewItems.nth(1).innerText()).toBe(drawnPairSecondText);

    // Confirm and start -> Fixed Pairs tab lists locked teams without swap controls
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Comenzar torneo' }).click();

    await page.getByRole('button', { name: 'Parejas fijas' }).click();
    await expect(
      page.getByText(/ambos compañeros permanecen juntos durante todo el todos contra todos/i)
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sortear parejas' })).toHaveCount(0);
  });
});
