#![cfg_attr(target_arch = "wasm32", no_std)]

use core::cell::UnsafeCell;

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// Phase constants matching `SimSnapshot::phase`.
pub const PHASE_OFF: u8 = 0;
pub const PHASE_INIT: u8 = 1;
pub const PHASE_ACTIVE: u8 = 2;

/// Flag bit positions in `SimSnapshot::flags`.
pub const FLAG_TEMP_LOW: u8 = 1 << 0;
pub const FLAG_TEMP_HIGH: u8 = 1 << 1;
pub const FLAG_TEMP_OUT: u8 = 1 << 2;
pub const FLAG_HUM_LOW: u8 = 1 << 3;
pub const FLAG_HUM_HIGH: u8 = 1 << 4;
pub const FLAG_HUM_OUT: u8 = 1 << 5;
pub const FLAG_IS_DARK: u8 = 1 << 6;
pub const FLAG_BUZZER_ON: u8 = 1 << 7;

/// Pin bit masks on GPIOA (`GPIOA->ODR`).
pub const PA4_LED1_STATUS: u32 = 1 << 4;
pub const PA5_LED2_HOT_DARK: u32 = 1 << 5;
pub const PA6_LED3_XOR: u32 = 1 << 6;
pub const PA7_LED4_HOT_HUMID: u32 = 1 << 7;
pub const PA9_BUZZER: u32 = 1 << 9;

/// Pin bit masks on GPIOC (`GPIOC->IDR`, active-low buttons).
pub const PC11_POWER: u32 = 1 << 11;
pub const PC12_SEL_MSB: u32 = 1 << 12;
pub const PC13_SEL_LSB: u32 = 1 << 13;

/// Fixed hardware configuration register values from firmware init.
/// RCC->AHB2ENR: bit 0 (GPIOAEN) | bit 2 (GPIOCEN) = 0b101 = 5.
pub const INIT_RCC_AHB2ENR: u32 = (1 << 0) | (1 << 2);

/// GPIOC->MODER: PC0, PC1, PC2 = 11 (analog); PC11, PC12, PC13 = 00 (input).
pub const INIT_GPIOC_MODER: u32 = (0b11 << 0) | (0b11 << 2) | (0b11 << 4);

/// GPIOC->PUPDR: 0 (external 4.7 kOhm pull-ups + 470 Ohm series resistors).
pub const INIT_GPIOC_PUPDR: u32 = 0;

/// GPIOA->MODER: PA4..PA7 (LEDs), PA8 (LCD RS), PA9 (Buzzer), PA10 (LCD E) = 01 (output).
pub const INIT_GPIOA_MODER: u32 =
    (1 << 8) | (1 << 10) | (1 << 12) | (1 << 14) | (1 << 16) | (1 << 18) | (1 << 20);

const OFF_DELAY_MS: u32 = 50;
const INIT_STEP_MS: u32 = 100;
const ACTIVE_DELAY_MS: u32 = 500;
const IRQ_DELAY_MS: u32 = 16;

const INIT_LED_PINS: [u32; 7] = [
    PA4_LED1_STATUS,
    PA5_LED2_HOT_DARK,
    PA6_LED3_XOR,
    PA7_LED4_HOT_HUMID,
    PA6_LED3_XOR,
    PA5_LED2_HOT_DARK,
    PA4_LED1_STATUS,
];

/// Zero-copy hardware and firmware snapshot exposed over WASM linear memory.
///
/// Fields are ordered by alignment descending (`u32`/`f32` -> `u16` -> `u8`)
/// with explicit 3-byte tail padding for a fixed 108-byte `#[repr(C)]` layout.
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct SimSnapshot {
    pub rcc_ahb2enr: u32,
    pub gpioc_moder: u32,
    pub gpioc_pupdr: u32,
    pub gpioc_idr: u32,
    pub gpioa_moder: u32,
    pub gpioa_odr: u32,
    pub v_temp: f32,
    pub v_light: f32,
    pub v_humid: f32,
    pub temp_c: f32,
    pub temp_f: f32,
    pub rh: f32,
    pub delay_remaining_ms: u32,
    pub delay_period_ms: u32,
    pub sample_count: u32,
    pub adc1_raw: [u16; 3],
    pub lcd_ddram: [u8; 32],
    pub started: u8,
    pub phase: u8,
    pub selector: u8,
    pub flags: u8,
    pub irq_mode: u8,
    pub init_dot_index: u8,
    pub init_led_step: u8,
    pub _pad: [u8; 3],
}

impl SimSnapshot {
    pub const fn new() -> Self {
        Self {
            rcc_ahb2enr: INIT_RCC_AHB2ENR,
            gpioc_moder: INIT_GPIOC_MODER,
            gpioc_pupdr: INIT_GPIOC_PUPDR,
            gpioc_idr: PC11_POWER | PC12_SEL_MSB | PC13_SEL_LSB,
            gpioa_moder: INIT_GPIOA_MODER,
            gpioa_odr: 0,
            v_temp: 0.0,
            v_light: 0.0,
            v_humid: 0.0,
            temp_c: 0.0,
            temp_f: 0.0,
            rh: 0.0,
            delay_remaining_ms: 0,
            delay_period_ms: OFF_DELAY_MS,
            sample_count: 0,
            adc1_raw: [0; 3],
            lcd_ddram: [b' '; 32],
            started: 0,
            phase: PHASE_OFF,
            selector: 0,
            flags: 0,
            irq_mode: 0,
            init_dot_index: 0,
            init_led_step: 0,
            _pad: [0; 3],
        }
    }
}

impl Default for SimSnapshot {
    fn default() -> Self {
        Self::new()
    }
}

/// Complete physical + firmware simulator state.
pub struct SimState {
    pub snapshot: SimSnapshot,
    temp_phys_c: f32,
    light_v: f32,
    rh_phys_pct: f32,
}

impl SimState {
    pub const fn new() -> Self {
        Self {
            snapshot: SimSnapshot::new(),
            temp_phys_c: 25.0,
            light_v: 2.0,
            rh_phys_pct: 45.0,
        }
    }

    pub fn reset(&mut self) {
        self.snapshot = SimSnapshot::new();
        self.temp_phys_c = 25.0;
        self.light_v = 2.0;
        self.rh_phys_pct = 45.0;
    }

    pub fn set_sensors(&mut self, temp_phys_c: f32, light_v: f32, rh_phys_pct: f32) {
        self.temp_phys_c = clamp_f32(temp_phys_c, -10.0, 60.0);
        self.light_v = clamp_f32(light_v, 1.24, 3.30);
        self.rh_phys_pct = clamp_f32(rh_phys_pct, 0.0, 100.0);
    }

    /// Sets physical active-low button states on `GPIOC->IDR` (1 = released, 0 = pressed).
    pub fn set_buttons(&mut self, power_pressed: bool, msb_pressed: bool, lsb_pressed: bool) {
        let mut idr = 0u32;
        if !power_pressed {
            idr |= PC11_POWER;
        }
        if !msb_pressed {
            idr |= PC12_SEL_MSB;
        }
        if !lsb_pressed {
            idr |= PC13_SEL_LSB;
        }
        self.snapshot.gpioc_idr = idr;
    }

    pub fn set_irq_mode(&mut self, irq_mode: bool) {
        let mode = u8::from(irq_mode);
        self.snapshot.irq_mode = mode;
        if self.snapshot.phase == PHASE_ACTIVE {
            let period = self.active_period_ms();
            self.snapshot.delay_period_ms = period;
            if self.snapshot.delay_remaining_ms > period {
                self.snapshot.delay_remaining_ms = period;
            }
        }
    }

    #[inline]
    fn power_pressed(&self) -> bool {
        (self.snapshot.gpioc_idr & PC11_POWER) == 0
    }

    #[inline]
    fn active_period_ms(&self) -> u32 {
        if self.snapshot.irq_mode == 1 {
            IRQ_DELAY_MS
        } else {
            ACTIVE_DELAY_MS
        }
    }

    fn clear_lcd(&mut self) {
        self.snapshot.lcd_ddram = [b' '; 32];
    }

    fn enter_off(&mut self) {
        self.snapshot.gpioa_odr = 0;
        self.clear_lcd();
        self.snapshot.started = 0;
        self.snapshot.phase = PHASE_OFF;
        self.snapshot.flags = 0;
        self.snapshot.delay_period_ms = OFF_DELAY_MS;
        self.snapshot.delay_remaining_ms = 0;
        self.snapshot.init_dot_index = 0;
        self.snapshot.init_led_step = 0;
    }

    fn enter_init(&mut self) {
        self.clear_lcd();
        write_bytes(&mut self.snapshot.lcd_ddram, 0, b"Initializing");
        self.snapshot.lcd_ddram[12] = b'.';
        self.snapshot.gpioa_odr = INIT_LED_PINS[0];
        self.snapshot.started = 0;
        self.snapshot.phase = PHASE_INIT;
        self.snapshot.flags = 0;
        self.snapshot.init_dot_index = 0;
        self.snapshot.init_led_step = 0;
        self.snapshot.delay_period_ms = INIT_STEP_MS;
        self.snapshot.delay_remaining_ms = INIT_STEP_MS;
    }

    fn run_active_pass(&mut self) {
        // 1. Physical sensor transfer functions -> 12-bit ADC1 quantization
        let v_temp_in = clamp_f64(0.5 + 0.01 * (self.temp_phys_c as f64), 0.0, 3.3);
        let v_light_in = clamp_f64(self.light_v as f64, 0.0, 3.3);
        let v_humid_in = clamp_f64(
            3.3 * (0.00636 * (self.rh_phys_pct as f64) + 0.1515),
            0.0,
            3.3,
        );

        let raw_temp = adc_quantize(v_temp_in);
        let raw_light = adc_quantize(v_light_in);
        let raw_humid = adc_quantize(v_humid_in);
        self.snapshot.adc1_raw = [raw_temp, raw_light, raw_humid];

        // 2. Firmware conversion matching C f64 -> f32 arithmetic
        let v_temp = ((raw_temp as f64 / 4096.0) * 3.3) as f32;
        let v_light = ((raw_light as f64 / 4096.0) * 3.3) as f32;
        let v_humid = ((raw_humid as f64 / 4096.0) * 3.3) as f32;

        let temp_c = ((v_temp as f64 - 0.5) / 0.01) as f32;
        let temp_f = ((temp_c as f64 * 9.0 / 5.0) + 32.0) as f32;
        let rh = (((v_humid as f64 / 3.3) - 0.1515) / 0.00636) as f32;

        self.snapshot.v_temp = v_temp;
        self.snapshot.v_light = v_light;
        self.snapshot.v_humid = v_humid;
        self.snapshot.temp_c = temp_c;
        self.snapshot.temp_f = temp_f;
        self.snapshot.rh = rh;

        // 3. Threshold evaluation
        let temp_low = temp_c < 18.0;
        let temp_high = temp_c > 28.0;
        let temp_out = temp_low || temp_high;

        let hum_low = rh < 30.0;
        let hum_high = rh > 60.0;
        let hum_out = hum_low || hum_high;

        let is_dark = v_light > 3.0;

        // 4. Selector decode from active-low GPIOC->IDR bits 12 (MSB) and 13 (LSB)
        let btn_msb = u8::from((self.snapshot.gpioc_idr & PC12_SEL_MSB) == 0);
        let btn_lsb = u8::from((self.snapshot.gpioc_idr & PC13_SEL_LSB) == 0);
        let selector = (btn_msb << 1) | btn_lsb;
        self.snapshot.selector = selector;

        // 5. LCD formatting & mode-dependent buzzer logic
        self.clear_lcd();
        let buzzer_on = match selector {
            0 => {
                let mut col = write_bytes(&mut self.snapshot.lcd_ddram, 0, b"Temp: ");
                col = write_f32_2dp(&mut self.snapshot.lcd_ddram, col, temp_c);
                write_bytes(&mut self.snapshot.lcd_ddram, col, b" C");
                let status: &[u8] = if temp_low {
                    b"Low"
                } else if temp_high {
                    b"High"
                } else {
                    b"Normal"
                };
                write_bytes(&mut self.snapshot.lcd_ddram, 16, status);
                temp_out
            }
            1 => {
                let mut col = write_bytes(&mut self.snapshot.lcd_ddram, 0, b"Hum:  ");
                col = write_f32_2dp(&mut self.snapshot.lcd_ddram, col, rh);
                write_bytes(&mut self.snapshot.lcd_ddram, col, b" %");
                let status: &[u8] = if hum_low {
                    b"Low"
                } else if hum_high {
                    b"High"
                } else {
                    b"Normal"
                };
                write_bytes(&mut self.snapshot.lcd_ddram, 16, status);
                hum_out
            }
            2 => {
                let mut col = write_bytes(&mut self.snapshot.lcd_ddram, 0, b"Light: ");
                col = write_f32_2dp(&mut self.snapshot.lcd_ddram, col, v_light);
                write_bytes(&mut self.snapshot.lcd_ddram, col, b" V");
                let status: &[u8] = if is_dark { b"Dark" } else { b"Bright" };
                write_bytes(&mut self.snapshot.lcd_ddram, 16, status);
                false
            }
            _ => {
                let mut col = write_bytes(&mut self.snapshot.lcd_ddram, 0, b"Temp: ");
                col = write_f32_2dp(&mut self.snapshot.lcd_ddram, col, temp_f);
                write_bytes(&mut self.snapshot.lcd_ddram, col, b" F");
                let status: &[u8] = if temp_low {
                    b"Low"
                } else if temp_high {
                    b"High"
                } else {
                    b"Normal"
                };
                write_bytes(&mut self.snapshot.lcd_ddram, 16, status);
                temp_out
            }
        };

        // 6. GPIOA->ODR LEDs (PA4..PA7) & Piezo Buzzer (PA9)
        let mut odr = PA4_LED1_STATUS;
        if temp_high && is_dark {
            odr |= PA5_LED2_HOT_DARK;
        }
        if temp_out != hum_out {
            odr |= PA6_LED3_XOR;
        }
        if temp_high && hum_high {
            odr |= PA7_LED4_HOT_HUMID;
        }
        if buzzer_on {
            odr |= PA9_BUZZER;
        }
        self.snapshot.gpioa_odr = odr;

        // 7. Firmware flags bitmask
        let mut flags = 0u8;
        if temp_low {
            flags |= FLAG_TEMP_LOW;
        }
        if temp_high {
            flags |= FLAG_TEMP_HIGH;
        }
        if temp_out {
            flags |= FLAG_TEMP_OUT;
        }
        if hum_low {
            flags |= FLAG_HUM_LOW;
        }
        if hum_high {
            flags |= FLAG_HUM_HIGH;
        }
        if hum_out {
            flags |= FLAG_HUM_OUT;
        }
        if is_dark {
            flags |= FLAG_IS_DARK;
        }
        if buzzer_on {
            flags |= FLAG_BUZZER_ON;
        }
        self.snapshot.flags = flags;
        self.snapshot.sample_count = self.snapshot.sample_count.wrapping_add(1);
    }

    /// Advances the hardware/firmware timing state machine by `dt_ms` milliseconds.
    pub fn step_ms(&mut self, dt_ms: u32) {
        // Immediate state entry checks so even `step_ms(0)` reflects OFF -> INIT or INIT abort.
        match self.snapshot.phase {
            PHASE_OFF => {
                if self.power_pressed() {
                    self.enter_init();
                } else {
                    self.enter_off();
                    return;
                }
            }
            PHASE_INIT => {
                if !self.power_pressed() {
                    self.enter_off();
                    return;
                }
            }
            _ => {}
        }

        let mut remaining = dt_ms;
        while remaining > 0 {
            match self.snapshot.phase {
                PHASE_OFF => {
                    if self.power_pressed() {
                        self.enter_init();
                    } else {
                        self.enter_off();
                        break;
                    }
                }
                PHASE_INIT => {
                    if !self.power_pressed() {
                        self.enter_off();
                        break;
                    }
                    if remaining < self.snapshot.delay_remaining_ms {
                        self.snapshot.delay_remaining_ms -= remaining;
                        break;
                    }
                    remaining -= self.snapshot.delay_remaining_ms;

                    // Re-check PC11 on every step boundary (mid-loop abort fix).
                    if !self.power_pressed() {
                        self.enter_off();
                        break;
                    }

                    let next_step = self.snapshot.init_led_step + 1;
                    if (next_step as usize) < INIT_LED_PINS.len() {
                        self.snapshot.init_led_step = next_step;
                        self.snapshot.gpioa_odr = INIT_LED_PINS[next_step as usize];
                        self.snapshot.delay_remaining_ms = INIT_STEP_MS;
                    } else {
                        let next_dot = self.snapshot.init_dot_index + 1;
                        if next_dot < 4 {
                            self.snapshot.init_dot_index = next_dot;
                            self.snapshot.init_led_step = 0;
                            self.snapshot.lcd_ddram[12 + (next_dot as usize)] = b'.';
                            self.snapshot.gpioa_odr = INIT_LED_PINS[0];
                            self.snapshot.delay_remaining_ms = INIT_STEP_MS;
                        } else {
                            // 28th step completed: latch PA4, clear LCD, enter ACTIVE, run first pass.
                            self.clear_lcd();
                            self.snapshot.gpioa_odr = PA4_LED1_STATUS;
                            self.snapshot.started = 1;
                            self.snapshot.phase = PHASE_ACTIVE;
                            self.snapshot.init_dot_index = 4;
                            self.snapshot.init_led_step = 0;
                            self.run_active_pass();
                            let period = self.active_period_ms();
                            self.snapshot.delay_period_ms = period;
                            self.snapshot.delay_remaining_ms = period;
                        }
                    }
                }
                PHASE_ACTIVE => {
                    if remaining < self.snapshot.delay_remaining_ms {
                        self.snapshot.delay_remaining_ms -= remaining;
                        break;
                    }
                    remaining -= self.snapshot.delay_remaining_ms;

                    if !self.power_pressed() {
                        self.enter_off();
                        break;
                    }

                    self.run_active_pass();
                    let period = self.active_period_ms();
                    self.snapshot.delay_period_ms = period;
                    self.snapshot.delay_remaining_ms = period;
                }
                _ => {
                    self.enter_off();
                    break;
                }
            }
        }
    }
}

impl Default for SimState {
    fn default() -> Self {
        Self::new()
    }
}

#[inline]
fn clamp_f32(v: f32, min: f32, max: f32) -> f32 {
    if v < min {
        min
    } else if v > max {
        max
    } else {
        v
    }
}

#[inline]
fn clamp_f64(v: f64, min: f64, max: f64) -> f64 {
    if v < min {
        min
    } else if v > max {
        max
    } else {
        v
    }
}

#[inline]
fn adc_quantize(v_in: f64) -> u16 {
    let clamped = clamp_f64(v_in, 0.0, 3.3);
    let scaled = (clamped / 3.3) * 4096.0;
    if scaled <= 0.0 {
        0
    } else if scaled >= 4095.0 {
        4095
    } else {
        scaled as u16
    }
}

fn write_bytes(buf: &mut [u8; 32], start: usize, src: &[u8]) -> usize {
    let mut pos = start;
    let row_end = if start < 16 { 16 } else { 32 };
    let mut idx = 0;
    while idx < src.len() && pos < row_end {
        buf[pos] = src[idx];
        pos += 1;
        idx += 1;
    }
    pos
}

fn write_f32_2dp(buf: &mut [u8; 32], start: usize, val: f32) -> usize {
    let neg = val < 0.0;
    let abs_val = if neg { -(val as f64) } else { val as f64 };
    let scaled = (abs_val * 100.0 + 0.5) as u64;
    let whole = scaled / 100;
    let frac = scaled % 100;

    let mut tmp = [0u8; 20];
    let mut len = 0usize;

    if neg && scaled > 0 {
        tmp[len] = b'-';
        len += 1;
    }

    let mut digits = [0u8; 16];
    let mut dlen = 0usize;
    let mut n = whole;
    if n == 0 {
        digits[0] = b'0';
        dlen = 1;
    } else {
        while n > 0 && dlen < digits.len() {
            digits[dlen] = b'0' + (n % 10) as u8;
            n /= 10;
            dlen += 1;
        }
    }

    while dlen > 0 {
        dlen -= 1;
        tmp[len] = digits[dlen];
        len += 1;
    }

    tmp[len] = b'.';
    len += 1;
    tmp[len] = b'0' + (frac / 10) as u8;
    len += 1;
    tmp[len] = b'0' + (frac % 10) as u8;
    len += 1;

    write_bytes(buf, start, &tmp[..len])
}

struct SimCell(UnsafeCell<SimState>);

// SAFETY: WASM execution is single-threaded; host tests instantiate `SimState` directly.
unsafe impl Sync for SimCell {}

static GLOBAL_SIM: SimCell = SimCell(UnsafeCell::new(SimState::new()));

#[inline]
unsafe fn sim_mut() -> &'static mut SimState {
    // SAFETY: Single-threaded WASM C ABI caller owns exclusive access during each FFI call.
    unsafe { &mut *GLOBAL_SIM.0.get() }
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_reset() {
    // SAFETY: Exclusive single-threaded FFI access.
    unsafe { sim_mut().reset() };
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_set_sensors(temp_phys_c: f32, light_v: f32, rh_phys_pct: f32) {
    // SAFETY: Exclusive single-threaded FFI access.
    unsafe { sim_mut().set_sensors(temp_phys_c, light_v, rh_phys_pct) };
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_set_buttons(power_pressed: u32, msb_pressed: u32, lsb_pressed: u32) {
    // SAFETY: Exclusive single-threaded FFI access.
    unsafe { sim_mut().set_buttons(power_pressed != 0, msb_pressed != 0, lsb_pressed != 0) };
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_set_irq_mode(irq_mode: u32) {
    // SAFETY: Exclusive single-threaded FFI access.
    unsafe { sim_mut().set_irq_mode(irq_mode != 0) };
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_step_ms(dt_ms: u32) {
    // SAFETY: Exclusive single-threaded FFI access.
    unsafe { sim_mut().step_ms(dt_ms) };
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_snapshot_ptr() -> *const SimSnapshot {
    // SAFETY: Returns stable pointer to static `SimSnapshot` inside WASM linear memory.
    unsafe { &(*GLOBAL_SIM.0.get()).snapshot as *const SimSnapshot }
}

#[unsafe(no_mangle)]
pub extern "C" fn sim_snapshot_size() -> u32 {
    core::mem::size_of::<SimSnapshot>() as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use core::mem::{offset_of, size_of};

    fn lcd_row(snap: &SimSnapshot, row: usize) -> &str {
        let slice = if row == 0 {
            &snap.lcd_ddram[0..16]
        } else {
            &snap.lcd_ddram[16..32]
        };
        core::str::from_utf8(slice).expect("valid ASCII LCD buffer").trim_end()
    }

    #[test]
    fn snapshot_repr_c_layout_matches_abi_offsets() {
        assert_eq!(size_of::<SimSnapshot>(), 108);
        assert_eq!(offset_of!(SimSnapshot, rcc_ahb2enr), 0);
        assert_eq!(offset_of!(SimSnapshot, gpioc_moder), 4);
        assert_eq!(offset_of!(SimSnapshot, gpioc_pupdr), 8);
        assert_eq!(offset_of!(SimSnapshot, gpioc_idr), 12);
        assert_eq!(offset_of!(SimSnapshot, gpioa_moder), 16);
        assert_eq!(offset_of!(SimSnapshot, gpioa_odr), 20);
        assert_eq!(offset_of!(SimSnapshot, v_temp), 24);
        assert_eq!(offset_of!(SimSnapshot, v_light), 28);
        assert_eq!(offset_of!(SimSnapshot, v_humid), 32);
        assert_eq!(offset_of!(SimSnapshot, temp_c), 36);
        assert_eq!(offset_of!(SimSnapshot, temp_f), 40);
        assert_eq!(offset_of!(SimSnapshot, rh), 44);
        assert_eq!(offset_of!(SimSnapshot, delay_remaining_ms), 48);
        assert_eq!(offset_of!(SimSnapshot, delay_period_ms), 52);
        assert_eq!(offset_of!(SimSnapshot, sample_count), 56);
        assert_eq!(offset_of!(SimSnapshot, adc1_raw), 60);
        assert_eq!(offset_of!(SimSnapshot, lcd_ddram), 66);
        assert_eq!(offset_of!(SimSnapshot, started), 98);
        assert_eq!(offset_of!(SimSnapshot, phase), 99);
        assert_eq!(offset_of!(SimSnapshot, selector), 100);
        assert_eq!(offset_of!(SimSnapshot, flags), 101);
        assert_eq!(offset_of!(SimSnapshot, irq_mode), 102);
        assert_eq!(offset_of!(SimSnapshot, init_dot_index), 103);
        assert_eq!(offset_of!(SimSnapshot, init_led_step), 104);
    }

    #[test]
    fn active_low_gpioc_idr_and_init_registers() {
        let mut sim = SimState::new();
        assert_eq!(sim.snapshot.rcc_ahb2enr, 0b101);
        assert_eq!(sim.snapshot.gpioc_moder, 0x0000_003F);
        assert_eq!(sim.snapshot.gpioc_pupdr, 0);
        assert_eq!(sim.snapshot.gpioa_moder, 0x0015_5500);

        // All released => bits 11, 12, 13 HIGH (1)
        assert_eq!(sim.snapshot.gpioc_idr, PC11_POWER | PC12_SEL_MSB | PC13_SEL_LSB);

        // Press power (PC11) and LSB (PC13), release MSB (PC12)
        sim.set_buttons(true, false, true);
        assert_eq!(sim.snapshot.gpioc_idr, PC12_SEL_MSB);

        // Press all three => active-low 0
        sim.set_buttons(true, true, true);
        assert_eq!(sim.snapshot.gpioc_idr, 0);
    }

    #[test]
    fn full_2800ms_startup_sequence_and_led_sweep() {
        let mut sim = SimState::new();
        sim.set_sensors(25.0, 2.0, 45.0);
        sim.set_buttons(true, false, false);
        sim.step_ms(0);

        assert_eq!(sim.snapshot.phase, PHASE_INIT);
        assert_eq!(sim.snapshot.started, 0);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Initializing.");
        assert_eq!(sim.snapshot.gpioa_odr, PA4_LED1_STATUS);

        let expected_sweep = [
            PA4_LED1_STATUS,
            PA5_LED2_HOT_DARK,
            PA6_LED3_XOR,
            PA7_LED4_HOT_HUMID,
            PA6_LED3_XOR,
            PA5_LED2_HOT_DARK,
            PA4_LED1_STATUS,
        ];

        // Verify all 4 dots x 7 steps = 28 steps (2800 ms total)
        for dot in 0..4u8 {
            for (step_idx, &expected_led) in expected_sweep.iter().enumerate() {
                assert_eq!(sim.snapshot.phase, PHASE_INIT);
                assert_eq!(sim.snapshot.init_dot_index, dot);
                assert_eq!(sim.snapshot.init_led_step, step_idx as u8);
                assert_eq!(sim.snapshot.gpioa_odr, expected_led);

                let expected_dots = match dot {
                    0 => "Initializing.",
                    1 => "Initializing..",
                    2 => "Initializing...",
                    _ => "Initializing....",
                };
                assert_eq!(lcd_row(&sim.snapshot, 0), expected_dots);
                sim.step_ms(100);
            }
        }

        // Immediately active after 2800 ms
        assert_eq!(sim.snapshot.phase, PHASE_ACTIVE);
        assert_eq!(sim.snapshot.started, 1);
        assert_eq!(sim.snapshot.sample_count, 1);
        assert_eq!(sim.snapshot.gpioa_odr, PA4_LED1_STATUS);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Temp: 24.93 C");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Normal");
    }

    #[test]
    fn mid_animation_pc11_abort_clears_outputs_and_resets_started() {
        let mut sim = SimState::new();
        sim.set_buttons(true, false, false);
        sim.step_ms(1000); // mid-way through dot 2
        assert_eq!(sim.snapshot.phase, PHASE_INIT);
        assert_eq!(sim.snapshot.started, 0);
        assert_ne!(sim.snapshot.gpioa_odr, 0);

        // Release PC11 mid-animation
        sim.set_buttons(false, false, false);
        sim.step_ms(100);

        assert_eq!(sim.snapshot.phase, PHASE_OFF);
        assert_eq!(sim.snapshot.started, 0);
        assert_eq!(sim.snapshot.gpioa_odr, 0);
        assert_eq!(lcd_row(&sim.snapshot, 0), "");
        assert_eq!(lcd_row(&sim.snapshot, 1), "");
        assert_eq!(sim.snapshot.delay_period_ms, OFF_DELAY_MS);
    }

    #[test]
    fn humidity_12bit_quantization_at_30_and_60_percent() {
        let mut sim = SimState::new();
        sim.set_sensors(25.0, 2.0, 30.0);
        sim.set_buttons(true, false, true); // selector 01 (%RH)
        sim.step_ms(2800);

        assert_eq!(sim.snapshot.adc1_raw[2], 1402);
        assert!(sim.snapshot.rh < 30.0);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Hum:  30.00 %");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Low");
        assert_ne!(sim.snapshot.flags & FLAG_HUM_LOW, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);

        // 60.0% RH quantizes slightly below 60.0 -> Normal
        sim.set_sensors(25.0, 2.0, 60.0);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.adc1_raw[2], 2183);
        assert!(sim.snapshot.rh <= 60.0);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Hum:  59.98 %");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Normal");
        assert_eq!(sim.snapshot.flags & FLAG_HUM_OUT, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);
    }

    #[test]
    fn all_four_selectors_lcd_strings_and_buzzer_rules() {
        let mut sim = SimState::new();
        // Cold (-5 C), Normal RH (45%), Dark (3.15 V)
        sim.set_sensors(-5.0, 3.15, 45.0);
        sim.set_buttons(true, false, false); // 00: Temp C
        sim.step_ms(2800);
        assert_eq!(sim.snapshot.selector, 0);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Temp: -5.04 C");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Low");
        assert_ne!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);

        // 01: Humidity % (Normal -> buzzer OFF even though temp is out of range)
        sim.set_buttons(true, false, true);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.selector, 1);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Hum:  44.97 %");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Normal");
        assert_eq!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);

        // 10: Light V (Dark -> buzzer EXEMPT even when temp & hum are out of range)
        sim.set_sensors(35.0, 3.15, 75.0);
        sim.set_buttons(true, true, false);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.selector, 2);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Light: 3.15 V");
        assert_eq!(lcd_row(&sim.snapshot, 1), "Dark");
        assert_eq!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);
        assert_eq!(sim.snapshot.flags & FLAG_BUZZER_ON, 0);

        // 11: Temp F (Hot -> buzzer ON)
        sim.set_buttons(true, true, true);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.selector, 3);
        assert_eq!(lcd_row(&sim.snapshot, 0), "Temp: 95.00 F");
        assert_eq!(lcd_row(&sim.snapshot, 1), "High");
        assert_ne!(sim.snapshot.gpioa_odr & PA9_BUZZER, 0);
    }

    #[test]
    fn led2_led3_xor_and_led4_truth_table() {
        let mut sim = SimState::new();
        sim.set_buttons(true, false, false);
        sim.step_ms(2800);

        // Both normal, bright -> only PA4
        sim.set_sensors(25.0, 2.0, 45.0);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.gpioa_odr, PA4_LED1_STATUS);

        // Temp high only, bright -> PA4 + PA6 (XOR) + PA9 (buzzer in sel 00)
        sim.set_sensors(35.0, 2.0, 45.0);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.gpioa_odr & PA5_LED2_HOT_DARK, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA7_LED4_HOT_HUMID, 0);

        // Temp high + dark, hum normal -> PA4 + PA5 + PA6 (XOR)
        sim.set_sensors(35.0, 3.2, 45.0);
        sim.step_ms(500);
        assert_ne!(sim.snapshot.gpioa_odr & PA5_LED2_HOT_DARK, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA7_LED4_HOT_HUMID, 0);

        // Hum high only, bright -> PA4 + PA6 (XOR)
        sim.set_sensors(25.0, 2.0, 75.0);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.gpioa_odr & PA5_LED2_HOT_DARK, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA7_LED4_HOT_HUMID, 0);

        // Both Temp high AND Hum high, bright -> PA4 + PA7, PA6 (XOR) OFF!
        sim.set_sensors(35.0, 2.0, 75.0);
        sim.step_ms(500);
        assert_eq!(sim.snapshot.gpioa_odr & PA5_LED2_HOT_DARK, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA7_LED4_HOT_HUMID, 0);

        // Both Temp high AND Hum high AND Dark -> PA4 + PA5 + PA7, PA6 (XOR) OFF!
        sim.set_sensors(35.0, 3.2, 75.0);
        sim.step_ms(500);
        assert_ne!(sim.snapshot.gpioa_odr & PA5_LED2_HOT_DARK, 0);
        assert_eq!(sim.snapshot.gpioa_odr & PA6_LED3_XOR, 0);
        assert_ne!(sim.snapshot.gpioa_odr & PA7_LED4_HOT_HUMID, 0);
    }

    #[test]
    fn delay_500_blocking_vs_fast_poll_response_latency() {
        // 1. Delay(500) mode: releasing PC11 mid-delay does not take effect until 500 ms expires.
        let mut sim_delay = SimState::new();
        sim_delay.set_buttons(true, false, false);
        sim_delay.step_ms(2800);
        assert_eq!(sim_delay.snapshot.phase, PHASE_ACTIVE);
        assert_eq!(sim_delay.snapshot.delay_remaining_ms, 500);

        // Release power button and step 499 ms: still ACTIVE due to blocking Delay(500)
        sim_delay.set_buttons(false, false, false);
        sim_delay.step_ms(499);
        assert_eq!(sim_delay.snapshot.phase, PHASE_ACTIVE);
        assert_eq!(sim_delay.snapshot.delay_remaining_ms, 1);

        // Remaining 1 ms expires -> firmware polls PC11 and turns OFF
        sim_delay.step_ms(1);
        assert_eq!(sim_delay.snapshot.phase, PHASE_OFF);
        assert_eq!(sim_delay.snapshot.started, 0);

        // 2. 16 ms simulated-timer polling mode: keeps 2800 ms startup, then responds within 16 ms.
        let mut sim_irq = SimState::new();
        sim_irq.set_irq_mode(true);
        sim_irq.set_buttons(true, false, false);
        sim_irq.step_ms(2799);
        assert_eq!(sim_irq.snapshot.phase, PHASE_INIT);
        sim_irq.step_ms(1);
        assert_eq!(sim_irq.snapshot.phase, PHASE_ACTIVE);
        assert_eq!(sim_irq.snapshot.delay_period_ms, 16);

        // Release power button and step 16 ms -> immediately turns OFF
        sim_irq.set_buttons(false, false, false);
        sim_irq.step_ms(16);
        assert_eq!(sim_irq.snapshot.phase, PHASE_OFF);
        assert_eq!(sim_irq.snapshot.started, 0);
    }
}
