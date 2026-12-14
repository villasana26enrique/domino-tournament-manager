import { expect, test } from '@playwright/test';

test.describe('Domino Tournament Manager — Individual Swiss E2E (ES)', () => {
  test('runs complete 10-player Individual Swiss with byes, progressive reload persistence, 0px overflow, no Buchholz, and PDF export', async ({
    page
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    if (isMobile) {
      await page.setViewportSize({ width: 375, height: 812 });
    }

    await page.goto('/app/?lang=es');

    // 1. Create Individual tournament
    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Suizo Individual E2E');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    // 2. Register 10 players (odd mod-4 -> 2 tables + 2 byes per jornada)
    await page.getByRole('button', { name: 'Pegar lista', exact: true }).click();
    const players10 = Array.from({ length: 10 }, (_, idx) => `Vecino ${idx + 1}`).join('\n');
    await page.getByLabel('Pegar lista de jugadores').fill(players10);
    await page.getByRole('button', { name: 'Agregar lista' }).click();
    await expect(page.getByText('Vecino 10', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();

    // 3. Verify only 2 formats exist and Método suizo is selected by default
    const formatSection = page.getByTestId('preview-format-section');
    await expect(formatSection.getByRole('button')).toHaveCount(2);
    await expect(formatSection.getByRole('button', { name: /Método suizo/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(formatSection.getByText(/Por rondas/i)).toHaveCount(0);

    // Configure 2 jornadas in settings
    await page.getByText(/Ajustes del torneo/i).click();
    await page.getByLabel(/Cantidad de jornadas/i).selectOption('2');

    // Start tournament -> clock starts manually
    await page.getByRole('button', { name: 'Comenzar torneo', exact: true }).click();
    await expect(page.getByText(/Jornada 1 de 2 · Meta 100 pts/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar reloj', exact: true })).toBeVisible();

    // Record Jornada 1 (2 tables)
    await page.getByRole('button', { name: 'Iniciar reloj', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Anotar puntos', exact: true })).toHaveCount(2);
    for (let m = 0; m < 2; m += 1) {
      await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
      await page.locator('#score-pair-a').fill('106');
      await page.locator('#score-pair-b').fill('70');
      await page.getByRole('button', { name: 'Confirmar resultado' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
    }

    // Advance to Jornada 2, reload, verify Home card badge & resume persistence
    await page.getByRole('button', { name: 'Siguiente ronda', exact: true }).click();
    await expect(page.getByText(/Jornada 2 de 2 · Meta 100 pts/i)).toBeVisible();

    await page.reload();
    const swissCard = page.locator('article', { hasText: 'Suizo Individual E2E' });
    await expect(swissCard).toContainText(/Sistema suizo/i);
    await swissCard.getByRole('button', { name: 'Continuar torneo' }).click();
    await expect(page.getByText(/Jornada 2 de 2 · Meta 100 pts/i)).toBeVisible();

    // Record Jornada 2 (2 tables) and finish tournament
    for (let m = 0; m < 2; m += 1) {
      await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
      await page.locator('#score-pair-a').fill('104');
      await page.locator('#score-pair-b').fill('75');
      await page.getByRole('button', { name: 'Confirmar resultado' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
    }

    if (isMobile) {
      const overflowActive = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflowActive).toBeLessThanOrEqual(0);
    }

    await page.getByRole('button', { name: 'Finalizar torneo', exact: true }).click();

    await expect(
      page.getByText(/🏆 (Campeón Individual|Empate en 1\.º puesto)/i)
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Rivales', exact: true })).toHaveCount(0);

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
