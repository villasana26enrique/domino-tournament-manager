import { expect, test } from '@playwright/test';

test.describe('UX Simplification Audit & Mobile Flow (375x812 & 1280x812)', () => {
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

  test('completes full 8-player mobile journey (375x812) with reachable controls, single primary CTA, no overlap, and clock stopped on next round', async ({
    page
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/app/?lang=es');

    // 1. Clean modality names without hyphenated subtitles
    await expect(page.getByRole('radio', { name: 'Individual', exact: true })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Por parejas', exact: true })).toBeVisible();

    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Torneo Simplificado 375');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    // 2. Registration: bulk & sample start collapsed, single "Continuar" CTA disabled until >= 4 players
    const viewTablesBtn = page.getByRole('button', { name: 'Continuar', exact: true });
    await expect(viewTablesBtn).toHaveCount(1);
    await expect(viewTablesBtn).toBeDisabled();

    const pasteToggle = page.getByRole('button', { name: 'Pegar lista', exact: true });
    const sampleToggle = page.getByRole('button', { name: 'Jugadores de prueba', exact: true });
    await expect(pasteToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(sampleToggle).toHaveAttribute('aria-expanded', 'false');

    // Register 8 players individually cleanly
    const singleInput = page.getByLabel('Nombre del jugador');
    const addBtn = page.getByRole('button', { name: 'Agregar', exact: true });
    for (let i = 1; i <= 8; i += 1) {
      await singleInput.fill(`Amigo ${i}`);
      await addBtn.click();
      await expect(page.getByText(`Amigo ${i}`, { exact: true })).toBeVisible();
      await expect(singleInput).toBeFocused();
      if (i < 4) {
        await expect(viewTablesBtn).toBeDisabled();
      }
    }
    await expect(viewTablesBtn).toBeEnabled();

    // Verify bottom bar never overlaps the last registered player when scrolled to bottom
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const overlapCheck = await page.evaluate(() => {
      const items = [...document.querySelectorAll('li')];
      const lastItem = items[items.length - 1];
      const verMesas = [...document.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Continuar'
      );
      if (!lastItem || !verMesas) return { ok: false };
      const bar = verMesas.parentElement!;
      const itemRect = lastItem.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      return {
        ok: itemRect.bottom <= barRect.top + 1,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    expect(overlapCheck.ok).toBe(true);
    expect(overlapCheck.overflow).toBeLessThanOrEqual(0);

    // 3. Preview: Initial tables prioritized above collapsed Settings & Rules, single "Comenzar torneo"
    await viewTablesBtn.click();
    const startTournamentBtn = page.getByRole('button', { name: 'Comenzar torneo', exact: true });
    await expect(startTournamentBtn).toHaveCount(1);
    await expect(startTournamentBtn).toBeVisible();
    await expect(page.getByText('Mesa 1')).toBeVisible();

    const previewOrder = await page.evaluate(() => {
      const mesa = [...document.querySelectorAll('span')].find(
        (el) => el.textContent?.trim() === 'Mesa 1'
      );
      const settingsSummary = [...document.querySelectorAll('summary')].find((el) =>
        el.textContent?.includes('Ajustes del torneo')
      );
      if (!mesa || !settingsSummary) return { valid: false };
      const settingsDetails = settingsSummary.closest('details');
      return {
        valid:
          mesa.getBoundingClientRect().top < settingsSummary.getBoundingClientRect().top &&
          settingsDetails?.open === false
      };
    });
    expect(previewOrder.valid).toBe(true);

    // 4. Active round -> start clock manually
    await startTournamentBtn.click();
    await expect(page.getByText(/Jornada 1 de 3/i)).toBeVisible();
    await expect(page.getByText(/Ronda 1 \(Ronda 1/i)).toHaveCount(0);
    await expect(page.getByText('Reglamento oficial congelado')).toHaveCount(0);
    const startClockBtn = page.getByRole('button', { name: 'Iniciar reloj', exact: true });
    await expect(startClockBtn).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finalizar tiempo' })).toHaveCount(0);

    await startClockBtn.click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    const optionsBtn = page.getByRole('button', { name: 'Opciones del reloj', exact: true });
    await expect(optionsBtn).toHaveAttribute('aria-expanded', 'false');

    // Open clock options and confirm "Finalizar tiempo" + sound controls are grouped inside, then close
    await optionsBtn.click();
    await expect(page.getByRole('button', { name: 'Finalizar tiempo', exact: true })).toBeVisible();
    await optionsBtn.click();

    // Check 375x812 layout metrics: compact running timer & first "Anotar puntos" visible without deep scrolling
    const activeMetrics = await page.evaluate(() => {
      const timer = document.querySelector('[data-testid="round-timer-panel"]');
      const scoreButtons = [...document.querySelectorAll('button')].filter(
        (b) => b.textContent?.trim() === 'Anotar puntos'
      );
      return {
        timerHeight: timer ? Math.round(timer.getBoundingClientRect().height) : 999,
        firstBtnTop: scoreButtons[0] ? Math.round(scoreButtons[0].getBoundingClientRect().top) : 999,
        firstBtnBottom: scoreButtons[0]
          ? Math.round(scoreButtons[0].getBoundingClientRect().bottom)
          : 999,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    expect(activeMetrics.overflow).toBeLessThanOrEqual(0);
    expect(activeMetrics.timerHeight).toBeLessThan(150);
    expect(activeMetrics.firstBtnTop).toBeLessThan(650);
    expect(activeMetrics.firstBtnBottom).toBeLessThanOrEqual(812);

    // 5. Record Table 1 -> Siguiente ronda MUST stay disabled while Table 2 is pending
    const nextRoundBtn = page.getByRole('button', { name: 'Siguiente ronda', exact: true });
    await expect(nextRoundBtn).toHaveCount(1);
    await expect(nextRoundBtn).toBeDisabled();

    await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
    await expect(page.locator('#score-pair-a')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('#score-pair-b')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('form select')).toHaveValue('target_score');
    await page.locator('#score-pair-a').fill('106');
    await page.locator('#score-pair-b').fill('72');
    await page.getByRole('button', { name: 'Confirmar resultado' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(nextRoundBtn).toBeDisabled();

    // Expire clock manually -> second table defaults endedBy to time_expired
    await optionsBtn.click();
    await page.getByRole('button', { name: 'Finalizar tiempo', exact: true }).click();
    await page.getByRole('button', { name: 'Anotar puntos', exact: true }).first().click();
    await expect(page.locator('form select')).toHaveValue('time_expired');
    await page.locator('#score-pair-a').fill('110');
    await page.locator('#score-pair-b').fill('80');
    await page.getByRole('button', { name: 'Confirmar resultado' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await expect(nextRoundBtn).toBeEnabled();
    await expect(nextRoundBtn).toBeInViewport();

    // Advance to Round 2 -> verify clock starts STOPPED (organizer must press Iniciar reloj)
    await nextRoundBtn.click();
    await expect(page.getByText(/Jornada 2 de 3/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar reloj', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toHaveCount(0);
  });

  test('verifies 1280x812 desktop flow for Fixed Pairs ("Por parejas") and single primary action per step', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 812 });
    await page.goto('/app/?lang=es');

    await page.getByRole('radio', { name: 'Por parejas', exact: true }).click();
    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Parejas UX Desktop');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Pegar lista de parejas' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    const p1 = page.getByLabel('Jugador 1');
    const p2 = page.getByLabel('Jugador 2');
    const addPairBtn = page.getByRole('button', { name: 'Agregar pareja', exact: true });
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ['José', 'Pedro'],
      ['Luis', 'Carlos']
    ];
    for (const [a, b] of pairs) {
      await p1.fill(a);
      await p2.fill(b);
      await addPairBtn.click();
      await expect(page.getByText(`${a} / ${b}`, { exact: true })).toBeVisible();
      await expect(p1).toBeFocused();
    }

    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Comenzar torneo', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Comenzar torneo', exact: true }).click();

    await page.getByRole('button', { name: 'Iniciar reloj', exact: true }).click();
    await page.getByRole('button', { name: 'Anotar puntos', exact: true }).click();
    await page.locator('#score-pair-a').fill('102');
    await page.locator('#score-pair-b').fill('64');
    await page.getByRole('button', { name: 'Confirmar resultado' }).click();

    const finishBtn = page.getByRole('button', { name: 'Finalizar torneo', exact: true });
    await expect(finishBtn).toHaveCount(1);
    await expect(finishBtn).toBeEnabled();
    await finishBtn.click();

    await expect(page.getByText(/🏆 Pareja campeona/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tarjeta WhatsApp (PNG)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar reporte PDF' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar reglamento PDF' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Más opciones', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Descargar reglamento PDF' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar copia de respaldo' })).toBeVisible();
  });
});
