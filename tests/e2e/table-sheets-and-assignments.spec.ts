import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.describe('Table Assignments & Printable Sheets PDFs E2E (ES)', () => {
  test('opens Ver asignaciones, filters players/codes, switches full jornada, downloads table sheets PDF, and completes tournament without printing', async ({
    page
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile';
    if (isMobile) {
      await page.setViewportSize({ width: 375, height: 812 });
    }

    await page.goto('/app/?lang=es');

    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Suizo Hojas E2E');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    await page.getByRole('button', { name: 'Pegar lista', exact: true }).click();
    const players10 = Array.from({ length: 10 }, (_, idx) => `Vecino ${idx + 1}`).join('\n');
    await page.getByLabel('Pegar lista de jugadores').fill(players10);
    await page.getByRole('button', { name: 'Agregar lista' }).click();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();

    await page.getByText(/Ajustes del torneo/i).click();
    await page.getByLabel(/Cantidad de jornadas/i).selectOption('2');
    await expect(page.getByText(/4 partidas/i)).toBeVisible();
    await page.getByLabel(/Mesas físicas disponibles/i).selectOption('custom');
    await page.getByLabel(/Número de mesas físicas/i).fill('1');
    await expect(page.getByText(/1 mesa · 2 turnos por jornada/i)).toBeVisible();

    await page.getByRole('button', { name: 'Comenzar torneo', exact: true }).click();
    await expect(page.getByText(/Jornada 1 de 2 — Turno 1 de 2/i)).toBeVisible();

    // Open Ver asignaciones modal
    await page.getByRole('button', { name: 'Ver asignaciones', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    if (isMobile) {
      const overflowModal = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflowModal).toBeLessThanOrEqual(0);
    }

    // Switch to Jornada completa (2 tables + 2 byes)
    await dialog.getByRole('button', { name: /Jornada completa/i }).click();
    await expect(dialog.getByRole('button', { name: /Descargar PDF de mesas \(2 hojas\)/i })).toBeVisible();

    // Search by Turno 2
    await dialog.getByPlaceholder(/Buscar por nombre/i).fill('Turno 2');
    await expect(dialog.getByText(/^Turno 2$/i)).toBeVisible();
    await expect(dialog.getByText(/^Turno 1$/i)).toHaveCount(0);
    await dialog.getByPlaceholder(/Buscar por nombre/i).fill('');

    // Trigger real Table Sheets PDF download
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /Descargar PDF de mesas/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const savedPath = await download.path();
    if (savedPath) {
      const buf = await fs.readFile(savedPath);
      expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    }

    // Close modal and complete tournament digitally
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(dialog).toBeHidden();

    for (let turn = 0; turn < 3; turn += 1) {
      await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
      await page.locator('#score-pair-a').fill('105');
      await page.locator('#score-pair-b').fill('75');
      await page.getByRole('button', { name: 'Confirmar resultado' }).click();
      await page.getByRole('button', { name: 'Siguiente ronda', exact: true }).click();
    }

    await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
    await page.locator('#score-pair-a').fill('102');
    await page.locator('#score-pair-b').fill('80');
    await page.getByRole('button', { name: 'Confirmar resultado' }).click();
    await page.getByRole('button', { name: 'Finalizar torneo', exact: true }).click();

    await expect(
      page.getByText(/🏆 (Campeón Individual|Empate en 1\.º puesto)/i)
    ).toBeVisible();
  });
});
