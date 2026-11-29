import assert from 'node:assert/strict';

// Send browser-level touch input so native scrolling and range defaults actually run.
export async function verifyInspectorTouch(page) {
  const touch = await page.context().newCDPSession(page);
  const panel = page.locator('#parameters');
  const scroll = () => panel.evaluate(el => el.scrollTop);
  const value = selector => page.locator(selector).inputValue();
  async function point(selector, fraction = 0.5) {
    const el = page.locator(selector);
    await el.evaluate(node => node.scrollIntoView({ block: 'center' }));
    const box = await el.boundingBox();
    return { x: box.x + box.width * fraction, y: box.y + box.height / 2 };
  }
  async function swipe(start, dx, dy, end = 'touchEnd') {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [start]);
    for (let i = 1; i <= 10; i++) {
      await send('touchMove', [{ x: start.x + dx * i / 10, y: start.y + dy * i / 10 }]);
    }
    // Lift after the finger stops, so momentum cannot carry over to the next assertion.
    await page.waitForTimeout(160);
    await send(end, []);
  }

  try {
    const densityBefore = await value('#density');
    const canvas = await page.locator('#stage').boundingBox();
    const actions = await page.locator('.top-actions').boundingBox();
    for (const [selector, fraction, dy] of [['#density', 0.7, -90], ['#weight', 0.5, 65], ['#width', 0.5, -70], ['#angle', 0.12, -75]]) {
      const start = await point(selector, fraction);
      const before = await scroll();
      await swipe(start, 5, dy);
      assert.ok((before - await scroll()) * Math.sign(dy) > 25, selector + ' must let the inspector scroll');
      assert.equal(await value('#density'), densityBefore);
      assert.ok(await page.locator('#undo').isDisabled(), selector + ' must not create an edit');
    }
    assert.deepEqual(await page.locator('#stage').boundingBox(), canvas);
    assert.deepEqual(await page.locator('.top-actions').boundingBox(), actions);

    const start = await point('#density', 0.25);
    const beforeDrag = await scroll();
    await swipe(start, 100, 6);
    assert.notEqual(await value('#density'), densityBefore);
    assert.equal(await scroll(), beforeDrag);
    await page.locator('#undo').tap();
    assert.equal(await value('#density'), densityBefore);
    assert.ok(await page.locator('#undo').isDisabled());

    await swipe(await point('#density', 0.25), 90, 4, 'touchCancel');
    assert.equal(await value('#density'), densityBefore);
    assert.ok(await page.locator('#undo').isDisabled());

    const tap = await point('#density', 0.85);
    await page.touchscreen.tap(tap.x, tap.y);
    assert.notEqual(await value('#density'), densityBefore);
    await page.locator('#undo').tap();

    const width = Number(await value('#width'));
    await swipe(await point('#width'), 32, 2);
    assert.equal(Number(await value('#width')), width + 32);
    await page.locator('#undo').tap();
    await page.locator('#width').tap();
    assert.ok(await page.locator('#width').evaluate(el => el === document.activeElement));
    await page.locator('#width').fill(String(width + 1));
    await page.locator('#width').press('Enter');
    assert.equal(Number(await value('#width')), width + 1);
    await page.locator('#undo').tap();

    const sizeBefore = await value('#size-value');
    const angleBefore = await value('#angle-value');
    await swipe(await point('#size', 0.2), 65, 2);
    assert.notEqual(await value('#size-value'), sizeBefore);
    assert.equal(await value('#angle-value'), angleBefore);
    await page.locator('#undo').tap();
    assert.equal(await value('#size-value'), sizeBefore);
  } finally {
    await touch.detach();
  }
}
