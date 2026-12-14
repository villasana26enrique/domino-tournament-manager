import { expect, test } from '@playwright/test';

test.describe('Domino Tournament Manager — Fixed Pairs Swiss E2E (ES)', () => {
  test('runs complete 5-pair Swiss tournament with byes, progressive reload persistence, 0px overflow, Rivales column, and PDF export', async ({
    page
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    if (isMobile) {
      await page.setViewportSize({ width: 375, height: 812 });
    }

    await page.goto('/app/?lang=es');

    // 1. Create Fixed Pairs tournament
    await page.getByRole('radio', { name: 'Por parejas', exact: true }).click();
    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Suizo E2E Club');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    // 2. Register 3 pairs -> verify Swiss stays disabled below 4 pairs
    await page.getByRole('button', { name: 'Pegar lista de parejas', exact: true }).click();
    await page
      .getByLabel('Pegar lista de parejas')
      .fill('José / Pedro\nLuis / Carlos\nMiguel / Ramón');
    await page.getByRole('button', { name: 'Agregar parejas en bloque' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('button', { name: /Sistema suizo/i })).toBeDisabled();

    // Go back and add 2 more pairs (5 odd pairs -> with byes)
    await page.getByRole('button', { name: /Editar parejas/i }).click();
    await page.getByRole('button', { name: 'Pegar lista de parejas', exact: true }).click();
    await page.getByLabel('Pegar lista de parejas').fill('Ana / María\nSofía / Elena');
    await page.getByRole('button', { name: 'Agregar parejas en bloque' }).click();
    await expect(page.getByRole('heading', { name: /Parejas \(5\)/i })).toBeVisible();

    await page.getByRole('button', { name: 'Continuar' }).click();
    const swissBtn = page.getByRole('button', { name: /Sistema suizo/i });
    await expect(swissBtn).toBeEnabled();
    await swissBtn.click();

    // Full schedule accordion is NOT shown in progressive Swiss
    await expect(page.getByText(/Calendario completo todos contra todos/i)).toHaveCount(0);

    // Start tournament
    await page.getByRole('button', { name: 'Comenzar torneo' }).click();
    await expect(page.getByRole('button', { name: 'Iniciar reloj', exact: true })).toBeVisible();

    // Play 3 Swiss rounds (5 pairs => 2 tables + 1 bye per round)
    for (let round = 1; round <= 3; round += 1) {
      await expect(page.getByText(new RegExp(`Jornada ${round} de 3`))).toBeVisible();
      await page.getByRole('button', { name: 'Iniciar reloj', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Anotar puntos', exact: true })).toHaveCount(2);

      for (let m = 0; m < 2; m += 1) {
        await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
        await page.locator('#score-pair-a').fill('106');
        await page.locator('#score-pair-b').fill('70');
        await page.getByRole('button', { name: 'Confirmar resultado' }).click();
        await expect(page.getByRole('dialog')).toBeHidden();
      }

      if (isMobile) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow).toBeLessThanOrEqual(0);
      }

      if (round < 3) {
        await page.getByRole('button', { name: 'Siguiente ronda', exact: true }).click();
        await expect(page.getByText(new RegExp(`Jornada ${round + 1} de 3`))).toBeVisible();
        // Reload after generating Round 2 to prove progressive schedule persists cleanly
        if (round === 1) {
          await page.reload();
          const swissHomeCard = page.locator('article', { hasText: 'Suizo E2E Club' });
          await expect(swissHomeCard).toContainText(/Sistema suizo/i);
          await expect(swissHomeCard).not.toContainText(/Todos contra todos/i);
          await swissHomeCard.getByRole('button', { name: 'Continuar torneo' }).click();
          await expect(page.getByText(/Jornada 2 de 3/)).toBeVisible();
        }
      } else {
        await page.getByRole('button', { name: 'Finalizar torneo', exact: true }).click();
      }
    }

    // Completed screen: Rivales column aligned with numeric Buchholz, champion visible, 0px overflow, PDF download works
    await expect(page.getByText(/🏆 (Pareja campeona|Empate en 1\.º puesto)/i)).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Rivales', exact: true })).toBeVisible();

    const standingsTable = page.locator('table').first();
    await expect(standingsTable.locator('thead th')).toHaveCount(12);
    const firstRowCells = standingsTable.locator('tbody tr').first().locator('td');
    await expect(firstRowCells).toHaveCount(12);
    await expect(firstRowCells.nth(6)).toHaveText(/^\d+(\.\d+)?$/);
    await expect(firstRowCells.nth(7)).toHaveText(/%$/);

    const overflowEnd = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowEnd).toBeLessThanOrEqual(0);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar reporte PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  });
});
