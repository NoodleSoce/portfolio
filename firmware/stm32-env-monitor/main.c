#include "proteus_l476_compat.h"
#include "lcd.h"
#include "adc.h"

int main(void) {
   RCC->AHB2ENR |= 5UL; // 101: enable GPIOA and GPIOC peripheral clocks

   // set PC0 (temp), PC1 (light), and PC2 (humidity) to analog mode (11) with no pull-up/pull-down
   GPIOC->MODER |= (3UL << (2 * 0)) | (3UL << (2 * 1)) | (3UL << (2 * 2));
   GPIOC->PUPDR &= ~((3UL << (2 * 0)) | (3UL << (2 * 1)) | (3UL << (2 * 2)));

   // set PC11 (power) and PC12, PC13 (selector MSB/LSB) as digital inputs (00)
   GPIOC->MODER &= ~((3UL << (2 * 11)) | (3UL << (2 * 12)) | (3UL << (2 * 13)));
   GPIOC->PUPDR &= ~((3UL << (2 * 11)) | (3UL << (2 * 12)) | (3UL << (2 * 13)));

   // set PA4-PA7 (LEDs 1 to 4) and PA9 (buzzer) as digital outputs (01)
   GPIOA->MODER &= ~((3UL << (2 * 4)) | (3UL << (2 * 5)) | (3UL << (2 * 6)) | (3UL << (2 * 7)) | (3UL << (2 * 9)));
   GPIOA->MODER |= ((1UL << (2 * 4)) | (1UL << (2 * 5)) | (1UL << (2 * 6)) | (1UL << (2 * 7)) | (1UL << (2 * 9)));

   // start with all LEDs and buzzer off
   GPIOA->ODR &= ~((15UL << 4) | (1UL << 9));

   lcd_init(); // initialize 16x2 LCD

   int32_t adc_temp, adc_light, adc_humid; // raw 12-bit adc readings (0 to 4095)
   float v_temp, v_light, v_humid; // converted sensor voltages (0.0 V to 3.3 V)
   float temp_c, temp_f, rh; // temperature (C, F) and relative humidity (%)

   // thresholds (documented for commercial building environmental monitoring):
   float temp_low_limit = 18.0; // min comfortable indoor temp in C (below = Low)
   float temp_high_limit = 28.0; // max acceptable indoor temp in C (above = High)
   float hum_low_limit = 30.0; // min acceptable relative humidity in % (rh < 30% = Low)
   float hum_high_limit = 60.0; // max acceptable relative humidity in % (rh > 60% = High)
   float light_threshold = 3.0; // voltage threshold for light sensor (between 1.24v and 3.3v where 3.3v is full darkness and 1.24 is full brightness)

   int started = 0; // tracks initialization status (0 = off, 1 = on)
   int btn_power, btn_msb, btn_lsb, selector; // PC11 = power, PC12 = selector MSB, PC13 = selector LSB
   int temp_low, temp_high, temp_out; // temperature boundary flags
   int hum_low, hum_high, hum_out; // humidity boundary flags
   int is_dark, buzzer_on; // light condition and buzzer control flags

   while (1) {
      // buttons are active-low due to external 4.7k pull-up resistors (0 = pressed)
      btn_power = ((GPIOC->IDR & (1UL << 11)) == 0); // pc11 power button status
      btn_msb = ((GPIOC->IDR & (1UL << 12)) == 0); // pc12 button pressed status
      btn_lsb = ((GPIOC->IDR & (1UL << 13)) == 0); // pc13 button pressed status
      selector = (btn_msb << 1) | btn_lsb; // combine pc13 and pc12 value into 1 selector in format (pc12 bit, pc13 bit)

      // turn everything off immediately when the power button is released
      if (!btn_power) {
	 GPIOA->ODR &= ~((15UL << 4) | (1UL << 9)); // turn  pa9 off (buzzer) and the 4 leds at pa4-pa7
	 lcd_clear();
	 started = 0; // set started status false
	 Delay(50);
	 continue;
      }

      // run the startup animation once when the power button is pressed
      if (!started) {
	 lcd_clear();
	 lcd_goto(0, 0);
	 lcd_puts("Initializing");

	 for (int i = 12; i <= 15; i++) {
            if ((GPIOC->IDR & (1UL << 11)) != 0) break; // stop midway if power button released

            lcd_goto(0, i); // put a dot after each run of the led sequence
            lcd_puts(".");

	    // turn leds 4 to 7 on sequentially turning off each after the other is turned on
            for (int j = 4; j <= 7; j++) {
	       if ((GPIOC->IDR & (1UL << 11)) != 0) break; // stop in  case button is released in the loop also since theres a delay
	       GPIOA->ODR &= ~(15UL << 4);
	       GPIOA->ODR |= (1UL << j);
	       Delay(100);
            }
	    // turn on leds 6 to 4 for the backwards sequence
            for (int j = 6; j >= 4; j--) {
               if ((GPIOC->IDR & (1UL << 11)) != 0) break; // stop here too in case
               GPIOA->ODR &= ~(15UL << 4);
	       GPIOA->ODR |= (1UL << j);
               Delay(100);
            }
         }
	 
	 // extra if statement fixes rest of code running without starter being 1 if released during for loops
	 if ((GPIOC->IDR & (1UL << 11)) != 0) {
	    GPIOA->ODR &= ~(15UL << 4);
	    lcd_clear();
	    continue;
	 }

	 // leave led 1 (pa4) on as the system status light
	 GPIOA->ODR &= ~(15UL << 4);
	 GPIOA->ODR |= (1UL << 4);
	 lcd_clear();
	 started = 1; // system is now started after animation is done
      }

      // read all three sensors
      ADC1_Init(0, 1, 6); // channel 1 for pc0 and resolution 12 bits
      adc_temp = Read_ADC1();
      v_temp = (adc_temp / 4096.0) * 3.3; // uses formula for 12 bits and 3.3v reference
      temp_c = (v_temp - 0.5) / 0.01; // formula from making relationship between degrees celsius and voltage reading from the temp sensor then adc
      temp_f = (temp_c * 9.0 / 5.0) + 32.0; // standard conversion formula from celsius to farenheit

      ADC1_Init(0, 2, 6); // channel 2 for pc1
      adc_light = Read_ADC1();
      v_light = (adc_light / 4096.0) * 3.3; // light level in voltage

      ADC1_Init(0, 3, 6); // channel 3 for pc2
      adc_humid = Read_ADC1();
      v_humid = (adc_humid / 4096.0) * 3.3; // given formula
      rh = ((v_humid / 3.3) - 0.1515) / 0.00636; // given formula

      // update condition flags
      temp_low = (temp_c < temp_low_limit); // check if temp is below minimum
      temp_high = (temp_c > temp_high_limit); // check if temp is above maximum
      temp_out = (temp_low || temp_high); // check if its belong either limit to know its not normal range of temp

      is_dark = (v_light > light_threshold); // voltage reading from light sensor increases as light level decreases so this checks voltage reading for light is higher than threshhold of being bright to know if its dark

      hum_low = (rh < hum_low_limit); // humidity below minimum 30%
      hum_high = (rh > hum_high_limit); // humidity above maximum 60%
      hum_out = (hum_low || hum_high);// check if humidity is outside normal range

      // led 2 (pa5): on when temperature is high and the room is dark
      if (temp_high && is_dark) GPIOA->ODR |= (1UL << 5);
      else GPIOA->ODR &= ~(1UL << 5);

      // led 3 (pa6): on when only one of temperature or humidity is out of range
      if (temp_out != hum_out) GPIOA->ODR |= (1UL << 6);
      else GPIOA->ODR &= ~(1UL << 6);

      // led 4 (pa7): on when both temperature and humidity are high
      if (temp_high && hum_high) GPIOA->ODR |= (1UL << 7);
      else GPIOA->ODR &= ~(1UL << 7);

      // show the selected reading on the lcd (00=C, 01=humidity, 10=light, 11=F)
      buzzer_on = 0; // buzzer status tracker
      
      lcd_clear();
      // both  buttons released
      if (selector == 0) {
	 // temp reading in celsius
	 lcd_puts("Temp: ");
	 lcd_putf(temp_c, 2);
	 lcd_puts(" C");
	 // temp level from range in second line
	 lcd_goto(1, 0);
	 if (temp_low) lcd_puts("Low");
	 else if (temp_high) lcd_puts("High");
	 else lcd_puts("Normal");

	 buzzer_on = temp_out; // buzzer should turn on if temp is out of normal range
      }
      // only pc13 pressed
      else if (selector == 1) {
	 // humidity reading in percent
	 lcd_puts("Hum:  ");
	 lcd_putf(rh, 2);
	 lcd_puts(" %");
	 // second line humidity range status
	 lcd_goto(1, 0);
	 if (hum_low) lcd_puts("Low");
	 else if (hum_high) lcd_puts("High");
	 else lcd_puts("Normal");

	 buzzer_on = hum_out; // buzzer if humidity out of normal range
      }
      // only pc12 pressed
      else if (selector == 2) {
	 // light level in voltage (decreases as light level gets brighter)
	 lcd_puts("Light: ");
	 lcd_putf(v_light, 2);
	 lcd_puts(" V");
	 // shows if dark or bright on second line
	 lcd_goto(1, 0);
	 if (is_dark) lcd_puts("Dark");
	 else lcd_puts("Bright");

	 buzzer_on = 0; // buzzer silent
      }
      // both pc12 and pc13 are pressed
      else {
	 // shows temp in farenheit
	 lcd_puts("Temp: ");
	 lcd_putf(temp_f, 2);
	 lcd_puts(" F");
	 // temp level status in range taken from celsius range
	 lcd_goto(1, 0);
	 if (temp_low) lcd_puts("Low");
	 else if (temp_high) lcd_puts("High");
	 else lcd_puts("Normal");

	 buzzer_on = temp_out; // buzzer on if temp out of range
      }

      // control the buzzer on pa9 (off when light is selected or reading is normal)
      if (buzzer_on) GPIOA->ODR |= (1UL << 9);
      else GPIOA->ODR &= ~(1UL << 9);

      Delay(500);
   }
}
