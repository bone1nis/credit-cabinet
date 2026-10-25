import { expect, it } from 'vitest'
import { areaPath, compactRub, gaugePoint, loadTone, needleRotation, scaleLinear, valueDomain } from './chart'

it('шкала: 0 слева, 50 сверху, 100 справа', () => {
  const left = gaugePoint(0, 100, 100, 80)
  const top = gaugePoint(50, 100, 100, 80)
  const right = gaugePoint(100, 100, 100, 80)
  expect(left.x).toBeCloseTo(20)
  expect(left.y).toBeCloseTo(100)
  expect(top.x).toBeCloseTo(100)
  expect(top.y).toBeCloseTo(20)
  expect(right.x).toBeCloseTo(180)
})

it('стрелка поворачивается от −90° до 90° и не выходит за шкалу', () => {
  expect(needleRotation(0)).toBe(-90)
  expect(needleRotation(50)).toBe(0)
  expect(needleRotation(100)).toBe(90)
  expect(needleRotation(140)).toBe(90)
})

it('зона нагрузки: норма, близко к порогу, выше порога', () => {
  expect(loadTone(0.2, 0.35)).toBe('positive')
  expect(loadTone(0.3, 0.35)).toBe('attention')
  expect(loadTone(0.35, 0.35)).toBe('attention')
  expect(loadTone(0.36, 0.35)).toBe('negative')
})

it('ось Y всегда включает ноль', () => {
  const [min, max] = valueDomain([100, 300])
  expect(min).toBe(0)
  expect(max).toBeGreaterThan(300)
  const [negMin] = valueDomain([-50, 300])
  expect(negMin).toBeLessThan(-50)
})

it('шкала и область строятся по точкам', () => {
  expect(scaleLinear(0, 10, 0, 100)(5)).toBe(50)
  expect(areaPath([{ x: 0, y: 10 }, { x: 5, y: 20 }], 30)).toBe('M 0 10 L 5 20 L 5 30 L 0 30 Z')
  expect(areaPath([], 30)).toBe('')
})

it('компактная сумма для подписей', () => {
  expect(compactRub(1_250_000)).toBe('1,3 млн ₽')
  expect(compactRub(-80_400)).toBe('−80 тыс. ₽')
})
