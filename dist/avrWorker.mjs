var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../web/node_modules/avr8js/dist/cjs/cpu/interrupt.js
var require_interrupt = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/cpu/interrupt.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.avrInterrupt = avrInterrupt;
    function avrInterrupt(cpu, addr) {
      const sp = cpu.dataView.getUint16(93, true);
      cpu.data[sp] = cpu.pc & 255;
      cpu.data[sp - 1] = cpu.pc >> 8 & 255;
      if (cpu.pc22Bits) {
        cpu.data[sp - 2] = cpu.pc >> 16 & 255;
      }
      cpu.dataView.setUint16(93, sp - (cpu.pc22Bits ? 3 : 2), true);
      cpu.data[95] &= 127;
      cpu.cycles += 2;
      cpu.pc = addr;
    }
  }
});

// ../web/node_modules/avr8js/dist/cjs/cpu/cpu.js
var require_cpu = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/cpu/cpu.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.CPU = void 0;
    var interrupt_1 = require_interrupt();
    var registerSpace = 256;
    var MAX_INTERRUPTS = 128;
    var CPU2 = class {
      constructor(progMem, sramBytes = 8192) {
        this.progMem = progMem;
        this.sramBytes = sramBytes;
        this.data = new Uint8Array(this.sramBytes + registerSpace);
        this.data16 = new Uint16Array(this.data.buffer);
        this.dataView = new DataView(this.data.buffer);
        this.progBytes = new Uint8Array(this.progMem.buffer);
        this.readHooks = [];
        this.writeHooks = [];
        this.pendingInterrupts = new Array(MAX_INTERRUPTS);
        this.nextClockEvent = null;
        this.clockEventPool = [];
        this.pc22Bits = this.progBytes.length > 131072;
        this.gpioPorts = /* @__PURE__ */ new Set();
        this.gpioByPort = [];
        this.onWatchdogReset = () => {
        };
        this.pc = 0;
        this.cycles = 0;
        this.nextInterrupt = -1;
        this.maxInterrupt = 0;
        this.reset();
      }
      reset() {
        this.SP = this.data.length - 1;
        this.pc = 0;
        this.pendingInterrupts.fill(null);
        this.nextInterrupt = -1;
        this.nextClockEvent = null;
      }
      readData(addr) {
        if (addr >= 32 && this.readHooks[addr]) {
          return this.readHooks[addr](addr);
        }
        return this.data[addr];
      }
      writeData(addr, value, mask = 255) {
        const hook = this.writeHooks[addr];
        if (hook) {
          if (hook(value, this.data[addr], addr, mask)) {
            return;
          }
        }
        this.data[addr] = value;
      }
      get SP() {
        return this.dataView.getUint16(93, true);
      }
      set SP(value) {
        this.dataView.setUint16(93, value, true);
      }
      get SREG() {
        return this.data[95];
      }
      get interruptsEnabled() {
        return this.SREG & 128 ? true : false;
      }
      setInterruptFlag(interrupt) {
        const { flagRegister, flagMask, enableRegister, enableMask } = interrupt;
        if (interrupt.inverseFlag) {
          this.data[flagRegister] &= ~flagMask;
        } else {
          this.data[flagRegister] |= flagMask;
        }
        if (this.data[enableRegister] & enableMask) {
          this.queueInterrupt(interrupt);
        }
      }
      updateInterruptEnable(interrupt, registerValue) {
        const { enableMask, flagRegister, flagMask, inverseFlag } = interrupt;
        if (registerValue & enableMask) {
          const bitSet = this.data[flagRegister] & flagMask;
          if (inverseFlag ? !bitSet : bitSet) {
            this.queueInterrupt(interrupt);
          }
        } else {
          this.clearInterrupt(interrupt, false);
        }
      }
      queueInterrupt(interrupt) {
        const { address } = interrupt;
        this.pendingInterrupts[address] = interrupt;
        if (this.nextInterrupt === -1 || this.nextInterrupt > address) {
          this.nextInterrupt = address;
        }
        if (address > this.maxInterrupt) {
          this.maxInterrupt = address;
        }
      }
      clearInterrupt({ address, flagRegister, flagMask }, clearFlag = true) {
        if (clearFlag) {
          this.data[flagRegister] &= ~flagMask;
        }
        const { pendingInterrupts, maxInterrupt } = this;
        if (!pendingInterrupts[address]) {
          return;
        }
        pendingInterrupts[address] = null;
        if (this.nextInterrupt === address) {
          this.nextInterrupt = -1;
          for (let i = address + 1; i <= maxInterrupt; i++) {
            if (pendingInterrupts[i]) {
              this.nextInterrupt = i;
              break;
            }
          }
        }
      }
      clearInterruptByFlag(interrupt, registerValue) {
        const { flagRegister, flagMask } = interrupt;
        if (registerValue & flagMask) {
          this.data[flagRegister] &= ~flagMask;
          this.clearInterrupt(interrupt);
        }
      }
      addClockEvent(callback, cycles) {
        const { clockEventPool } = this;
        cycles = this.cycles + Math.max(1, cycles);
        const maybeEntry = clockEventPool.pop();
        const entry = maybeEntry !== null && maybeEntry !== void 0 ? maybeEntry : { cycles, callback, next: null };
        entry.cycles = cycles;
        entry.callback = callback;
        let { nextClockEvent: clockEvent } = this;
        let lastItem = null;
        while (clockEvent && clockEvent.cycles < cycles) {
          lastItem = clockEvent;
          clockEvent = clockEvent.next;
        }
        if (lastItem) {
          lastItem.next = entry;
          entry.next = clockEvent;
        } else {
          this.nextClockEvent = entry;
          entry.next = clockEvent;
        }
        return callback;
      }
      updateClockEvent(callback, cycles) {
        if (this.clearClockEvent(callback)) {
          this.addClockEvent(callback, cycles);
          return true;
        }
        return false;
      }
      clearClockEvent(callback) {
        let { nextClockEvent: clockEvent } = this;
        if (!clockEvent) {
          return false;
        }
        const { clockEventPool } = this;
        let lastItem = null;
        while (clockEvent) {
          if (clockEvent.callback === callback) {
            if (lastItem) {
              lastItem.next = clockEvent.next;
            } else {
              this.nextClockEvent = clockEvent.next;
            }
            if (clockEventPool.length < 10) {
              clockEventPool.push(clockEvent);
            }
            return true;
          }
          lastItem = clockEvent;
          clockEvent = clockEvent.next;
        }
        return false;
      }
      tick() {
        const { nextClockEvent } = this;
        if (nextClockEvent && nextClockEvent.cycles <= this.cycles) {
          nextClockEvent.callback();
          this.nextClockEvent = nextClockEvent.next;
          if (this.clockEventPool.length < 10) {
            this.clockEventPool.push(nextClockEvent);
          }
        }
        const { nextInterrupt } = this;
        if (this.interruptsEnabled && nextInterrupt >= 0) {
          const interrupt = this.pendingInterrupts[nextInterrupt];
          (0, interrupt_1.avrInterrupt)(this, interrupt.address);
          if (!interrupt.constant) {
            this.clearInterrupt(interrupt);
          }
        }
      }
    };
    exports.CPU = CPU2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/cpu/instruction.js
var require_instruction = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/cpu/instruction.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.avrInstruction = avrInstruction2;
    function isTwoWordInstruction(opcode) {
      return (
        /* LDS */
        (opcode & 65039) === 36864 || /* STS */
        (opcode & 65039) === 37376 || /* CALL */
        (opcode & 65038) === 37902 || /* JMP */
        (opcode & 65038) === 37900
      );
    }
    function avrInstruction2(cpu) {
      const opcode = cpu.progMem[cpu.pc];
      if ((opcode & 64512) === 7168) {
        const d = cpu.data[(opcode & 496) >> 4];
        const r = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        const sum = d + r + (cpu.data[95] & 1);
        const R = sum & 255;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= (R ^ r) & (d ^ R) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= sum & 256 ? 1 : 0;
        sreg |= 1 & (d & r | r & ~R | ~R & d) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 3072) {
        const d = cpu.data[(opcode & 496) >> 4];
        const r = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        const R = d + r & 255;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= (R ^ r) & (R ^ d) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= d + r & 256 ? 1 : 0;
        sreg |= 1 & (d & r | r & ~R | ~R & d) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65280) === 38400) {
        const addr = 2 * ((opcode & 48) >> 4) + 24;
        const value = cpu.dataView.getUint16(addr, true);
        const R = value + (opcode & 15 | (opcode & 192) >> 2) & 65535;
        cpu.dataView.setUint16(addr, R, true);
        let sreg = cpu.data[95] & 224;
        sreg |= R ? 0 : 2;
        sreg |= 32768 & R ? 4 : 0;
        sreg |= ~value & R & 32768 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= ~R & value & 32768 ? 1 : 0;
        cpu.data[95] = sreg;
        cpu.cycles++;
      } else if ((opcode & 64512) === 8192) {
        const R = cpu.data[(opcode & 496) >> 4] & cpu.data[opcode & 15 | (opcode & 512) >> 5];
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 61440) === 28672) {
        const R = cpu.data[((opcode & 240) >> 4) + 16] & (opcode & 15 | (opcode & 3840) >> 4);
        cpu.data[((opcode & 240) >> 4) + 16] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65039) === 37893) {
        const value = cpu.data[(opcode & 496) >> 4];
        const R = value >>> 1 | 128 & value;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 224;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= value & 1;
        sreg |= sreg >> 2 & 1 ^ sreg & 1 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65423) === 38024) {
        cpu.data[95] &= ~(1 << ((opcode & 112) >> 4));
      } else if ((opcode & 65032) === 63488) {
        const b = opcode & 7;
        const d = (opcode & 496) >> 4;
        cpu.data[d] = ~(1 << b) & cpu.data[d] | (cpu.data[95] >> 6 & 1) << b;
      } else if ((opcode & 64512) === 62464) {
        if (!(cpu.data[95] & 1 << (opcode & 7))) {
          cpu.pc = cpu.pc + (((opcode & 504) >> 3) - (opcode & 512 ? 64 : 0));
          cpu.cycles++;
        }
      } else if ((opcode & 64512) === 61440) {
        if (cpu.data[95] & 1 << (opcode & 7)) {
          cpu.pc = cpu.pc + (((opcode & 504) >> 3) - (opcode & 512 ? 64 : 0));
          cpu.cycles++;
        }
      } else if ((opcode & 65423) === 37896) {
        cpu.data[95] |= 1 << ((opcode & 112) >> 4);
      } else if ((opcode & 65032) === 64e3) {
        const d = cpu.data[(opcode & 496) >> 4];
        const b = opcode & 7;
        cpu.data[95] = cpu.data[95] & 191 | (d >> b & 1 ? 64 : 0);
      } else if ((opcode & 65038) === 37902) {
        const k = cpu.progMem[cpu.pc + 1] | (opcode & 1) << 16 | (opcode & 496) << 13;
        const ret = cpu.pc + 2;
        const sp = cpu.dataView.getUint16(93, true);
        const { pc22Bits } = cpu;
        cpu.data[sp] = 255 & ret;
        cpu.data[sp - 1] = ret >> 8 & 255;
        if (pc22Bits) {
          cpu.data[sp - 2] = ret >> 16 & 255;
        }
        cpu.dataView.setUint16(93, sp - (pc22Bits ? 3 : 2), true);
        cpu.pc = k - 1;
        cpu.cycles += pc22Bits ? 4 : 3;
      } else if ((opcode & 65280) === 38912) {
        const A = opcode & 248;
        const b = opcode & 7;
        const R = cpu.readData((A >> 3) + 32);
        const mask = 1 << b;
        cpu.writeData((A >> 3) + 32, R & ~mask, mask);
      } else if ((opcode & 65039) === 37888) {
        const d = (opcode & 496) >> 4;
        const R = 255 - cpu.data[d];
        cpu.data[d] = R;
        let sreg = cpu.data[95] & 225 | 1;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 5120) {
        const val1 = cpu.data[(opcode & 496) >> 4];
        const val2 = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        const R = val1 - val2;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= 0 !== ((val1 ^ val2) & (val1 ^ R) & 128) ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= val2 > val1 ? 1 : 0;
        sreg |= 1 & (~val1 & val2 | val2 & R | R & ~val1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 1024) {
        const arg1 = cpu.data[(opcode & 496) >> 4];
        const arg2 = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        let sreg = cpu.data[95];
        const r = arg1 - arg2 - (sreg & 1);
        sreg = sreg & 192 | (!r && sreg >> 1 & 1 ? 2 : 0) | (arg2 + (sreg & 1) > arg1 ? 1 : 0);
        sreg |= 128 & r ? 4 : 0;
        sreg |= (arg1 ^ arg2) & (arg1 ^ r) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= 1 & (~arg1 & arg2 | arg2 & r | r & ~arg1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 61440) === 12288) {
        const arg1 = cpu.data[((opcode & 240) >> 4) + 16];
        const arg2 = opcode & 15 | (opcode & 3840) >> 4;
        const r = arg1 - arg2;
        let sreg = cpu.data[95] & 192;
        sreg |= r ? 0 : 2;
        sreg |= 128 & r ? 4 : 0;
        sreg |= (arg1 ^ arg2) & (arg1 ^ r) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= arg2 > arg1 ? 1 : 0;
        sreg |= 1 & (~arg1 & arg2 | arg2 & r | r & ~arg1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 4096) {
        if (cpu.data[(opcode & 496) >> 4] === cpu.data[opcode & 15 | (opcode & 512) >> 5]) {
          const nextOpcode = cpu.progMem[cpu.pc + 1];
          const skipSize = isTwoWordInstruction(nextOpcode) ? 2 : 1;
          cpu.pc += skipSize;
          cpu.cycles += skipSize;
        }
      } else if ((opcode & 65039) === 37898) {
        const value = cpu.data[(opcode & 496) >> 4];
        const R = value - 1;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= 128 === value ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if (opcode === 38169) {
        const retAddr = cpu.pc + 1;
        const sp = cpu.dataView.getUint16(93, true);
        const eind = cpu.data[92];
        cpu.data[sp] = retAddr & 255;
        cpu.data[sp - 1] = retAddr >> 8 & 255;
        cpu.data[sp - 2] = retAddr >> 16 & 255;
        cpu.dataView.setUint16(93, sp - 3, true);
        cpu.pc = (eind << 16 | cpu.dataView.getUint16(30, true)) - 1;
        cpu.cycles += 3;
      } else if (opcode === 37913) {
        const eind = cpu.data[92];
        cpu.pc = (eind << 16 | cpu.dataView.getUint16(30, true)) - 1;
        cpu.cycles++;
      } else if (opcode === 38360) {
        const rampz = cpu.data[91];
        cpu.data[0] = cpu.progBytes[rampz << 16 | cpu.dataView.getUint16(30, true)];
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 36870) {
        const rampz = cpu.data[91];
        cpu.data[(opcode & 496) >> 4] = cpu.progBytes[rampz << 16 | cpu.dataView.getUint16(30, true)];
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 36871) {
        const rampz = cpu.data[91];
        const i = cpu.dataView.getUint16(30, true);
        cpu.data[(opcode & 496) >> 4] = cpu.progBytes[rampz << 16 | i];
        cpu.dataView.setUint16(30, i + 1, true);
        if (i === 65535) {
          cpu.data[91] = (rampz + 1) % (cpu.progBytes.length >> 16);
        }
        cpu.cycles += 2;
      } else if ((opcode & 64512) === 9216) {
        const R = cpu.data[(opcode & 496) >> 4] ^ cpu.data[opcode & 15 | (opcode & 512) >> 5];
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65416) === 776) {
        const v1 = cpu.data[((opcode & 112) >> 4) + 16];
        const v2 = cpu.data[(opcode & 7) + 16];
        const R = v1 * v2 << 1;
        cpu.dataView.setUint16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 0 : 2) | (v1 * v2 & 32768 ? 1 : 0);
        cpu.cycles++;
      } else if ((opcode & 65416) === 896) {
        const v1 = cpu.dataView.getInt8(((opcode & 112) >> 4) + 16);
        const v2 = cpu.dataView.getInt8((opcode & 7) + 16);
        const R = v1 * v2 << 1;
        cpu.dataView.setInt16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 0 : 2) | (v1 * v2 & 32768 ? 1 : 0);
        cpu.cycles++;
      } else if ((opcode & 65416) === 904) {
        const v1 = cpu.dataView.getInt8(((opcode & 112) >> 4) + 16);
        const v2 = cpu.data[(opcode & 7) + 16];
        const R = v1 * v2 << 1;
        cpu.dataView.setInt16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 2 : 0) | (v1 * v2 & 32768 ? 1 : 0);
        cpu.cycles++;
      } else if (opcode === 38153) {
        const retAddr = cpu.pc + 1;
        const sp = cpu.dataView.getUint16(93, true);
        const { pc22Bits } = cpu;
        cpu.data[sp] = retAddr & 255;
        cpu.data[sp - 1] = retAddr >> 8 & 255;
        if (pc22Bits) {
          cpu.data[sp - 2] = retAddr >> 16 & 255;
        }
        cpu.dataView.setUint16(93, sp - (pc22Bits ? 3 : 2), true);
        cpu.pc = cpu.dataView.getUint16(30, true) - 1;
        cpu.cycles += pc22Bits ? 3 : 2;
      } else if (opcode === 37897) {
        cpu.pc = cpu.dataView.getUint16(30, true) - 1;
        cpu.cycles++;
      } else if ((opcode & 63488) === 45056) {
        const i = cpu.readData((opcode & 15 | (opcode & 1536) >> 5) + 32);
        cpu.data[(opcode & 496) >> 4] = i;
      } else if ((opcode & 65039) === 37891) {
        const d = cpu.data[(opcode & 496) >> 4];
        const r = d + 1 & 255;
        cpu.data[(opcode & 496) >> 4] = r;
        let sreg = cpu.data[95] & 225;
        sreg |= r ? 0 : 2;
        sreg |= 128 & r ? 4 : 0;
        sreg |= 127 === d ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65038) === 37900) {
        cpu.pc = (cpu.progMem[cpu.pc + 1] | (opcode & 1) << 16 | (opcode & 496) << 13) - 1;
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 37382) {
        const r = (opcode & 496) >> 4;
        const clear = cpu.data[r];
        const value = cpu.readData(cpu.dataView.getUint16(30, true));
        cpu.writeData(cpu.dataView.getUint16(30, true), value & 255 - clear);
        cpu.data[r] = value;
      } else if ((opcode & 65039) === 37381) {
        const r = (opcode & 496) >> 4;
        const set = cpu.data[r];
        const value = cpu.readData(cpu.dataView.getUint16(30, true));
        cpu.writeData(cpu.dataView.getUint16(30, true), value | set);
        cpu.data[r] = value;
      } else if ((opcode & 65039) === 37383) {
        const r = cpu.data[(opcode & 496) >> 4];
        const R = cpu.readData(cpu.dataView.getUint16(30, true));
        cpu.writeData(cpu.dataView.getUint16(30, true), r ^ R);
        cpu.data[(opcode & 496) >> 4] = R;
      } else if ((opcode & 61440) === 57344) {
        cpu.data[((opcode & 240) >> 4) + 16] = opcode & 15 | (opcode & 3840) >> 4;
      } else if ((opcode & 65039) === 36864) {
        cpu.cycles++;
        const value = cpu.readData(cpu.progMem[cpu.pc + 1]);
        cpu.data[(opcode & 496) >> 4] = value;
        cpu.pc++;
      } else if ((opcode & 65039) === 36876) {
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(cpu.dataView.getUint16(26, true));
      } else if ((opcode & 65039) === 36877) {
        const x = cpu.dataView.getUint16(26, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(x);
        cpu.dataView.setUint16(26, x + 1, true);
      } else if ((opcode & 65039) === 36878) {
        const x = cpu.dataView.getUint16(26, true) - 1;
        cpu.dataView.setUint16(26, x, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(x);
      } else if ((opcode & 65039) === 32776) {
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(cpu.dataView.getUint16(28, true));
      } else if ((opcode & 65039) === 36873) {
        const y = cpu.dataView.getUint16(28, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(y);
        cpu.dataView.setUint16(28, y + 1, true);
      } else if ((opcode & 65039) === 36874) {
        const y = cpu.dataView.getUint16(28, true) - 1;
        cpu.dataView.setUint16(28, y, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(y);
      } else if ((opcode & 53768) === 32776 && opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8) {
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(cpu.dataView.getUint16(28, true) + (opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8));
      } else if ((opcode & 65039) === 32768) {
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(cpu.dataView.getUint16(30, true));
      } else if ((opcode & 65039) === 36865) {
        const z = cpu.dataView.getUint16(30, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(z);
        cpu.dataView.setUint16(30, z + 1, true);
      } else if ((opcode & 65039) === 36866) {
        const z = cpu.dataView.getUint16(30, true) - 1;
        cpu.dataView.setUint16(30, z, true);
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(z);
      } else if ((opcode & 53768) === 32768 && opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8) {
        cpu.cycles++;
        cpu.data[(opcode & 496) >> 4] = cpu.readData(cpu.dataView.getUint16(30, true) + (opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8));
      } else if (opcode === 38344) {
        cpu.data[0] = cpu.progBytes[cpu.dataView.getUint16(30, true)];
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 36868) {
        cpu.data[(opcode & 496) >> 4] = cpu.progBytes[cpu.dataView.getUint16(30, true)];
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 36869) {
        const i = cpu.dataView.getUint16(30, true);
        cpu.data[(opcode & 496) >> 4] = cpu.progBytes[i];
        cpu.dataView.setUint16(30, i + 1, true);
        cpu.cycles += 2;
      } else if ((opcode & 65039) === 37894) {
        const value = cpu.data[(opcode & 496) >> 4];
        const R = value >>> 1;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 224;
        sreg |= R ? 0 : 2;
        sreg |= value & 1;
        sreg |= sreg >> 2 & 1 ^ sreg & 1 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 11264) {
        cpu.data[(opcode & 496) >> 4] = cpu.data[opcode & 15 | (opcode & 512) >> 5];
      } else if ((opcode & 65280) === 256) {
        const r2 = 2 * (opcode & 15);
        const d2 = 2 * ((opcode & 240) >> 4);
        cpu.data[d2] = cpu.data[r2];
        cpu.data[d2 + 1] = cpu.data[r2 + 1];
      } else if ((opcode & 64512) === 39936) {
        const R = cpu.data[(opcode & 496) >> 4] * cpu.data[opcode & 15 | (opcode & 512) >> 5];
        cpu.dataView.setUint16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 0 : 2) | (32768 & R ? 1 : 0);
        cpu.cycles++;
      } else if ((opcode & 65280) === 512) {
        const R = cpu.dataView.getInt8(((opcode & 240) >> 4) + 16) * cpu.dataView.getInt8((opcode & 15) + 16);
        cpu.dataView.setInt16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 0 : 2) | (32768 & R ? 1 : 0);
        cpu.cycles++;
      } else if ((opcode & 65416) === 768) {
        const R = cpu.dataView.getInt8(((opcode & 112) >> 4) + 16) * cpu.data[(opcode & 7) + 16];
        cpu.dataView.setInt16(0, R, true);
        cpu.data[95] = cpu.data[95] & 252 | (65535 & R ? 0 : 2) | (32768 & R ? 1 : 0);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37889) {
        const d = (opcode & 496) >> 4;
        const value = cpu.data[d];
        const R = 0 - value;
        cpu.data[d] = R;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= 128 === R ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= R ? 1 : 0;
        sreg |= 1 & (R | value) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if (opcode === 0) {
      } else if ((opcode & 64512) === 10240) {
        const R = cpu.data[(opcode & 496) >> 4] | cpu.data[opcode & 15 | (opcode & 512) >> 5];
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 61440) === 24576) {
        const R = cpu.data[((opcode & 240) >> 4) + 16] | (opcode & 15 | (opcode & 3840) >> 4);
        cpu.data[((opcode & 240) >> 4) + 16] = R;
        let sreg = cpu.data[95] & 225;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 63488) === 47104) {
        cpu.writeData((opcode & 15 | (opcode & 1536) >> 5) + 32, cpu.data[(opcode & 496) >> 4]);
      } else if ((opcode & 65039) === 36879) {
        const value = cpu.dataView.getUint16(93, true) + 1;
        cpu.dataView.setUint16(93, value, true);
        cpu.data[(opcode & 496) >> 4] = cpu.data[value];
        cpu.cycles++;
      } else if ((opcode & 65039) === 37391) {
        const value = cpu.dataView.getUint16(93, true);
        cpu.data[value] = cpu.data[(opcode & 496) >> 4];
        cpu.dataView.setUint16(93, value - 1, true);
        cpu.cycles++;
      } else if ((opcode & 61440) === 53248) {
        const k = (opcode & 2047) - (opcode & 2048 ? 2048 : 0);
        const retAddr = cpu.pc + 1;
        const sp = cpu.dataView.getUint16(93, true);
        const { pc22Bits } = cpu;
        cpu.data[sp] = 255 & retAddr;
        cpu.data[sp - 1] = retAddr >> 8 & 255;
        if (pc22Bits) {
          cpu.data[sp - 2] = retAddr >> 16 & 255;
        }
        cpu.dataView.setUint16(93, sp - (pc22Bits ? 3 : 2), true);
        cpu.pc += k;
        cpu.cycles += pc22Bits ? 3 : 2;
      } else if (opcode === 38152) {
        const { pc22Bits } = cpu;
        const i = cpu.dataView.getUint16(93, true) + (pc22Bits ? 3 : 2);
        cpu.dataView.setUint16(93, i, true);
        cpu.pc = (cpu.data[i - 1] << 8) + cpu.data[i] - 1;
        if (pc22Bits) {
          cpu.pc |= cpu.data[i - 2] << 16;
        }
        cpu.cycles += pc22Bits ? 4 : 3;
      } else if (opcode === 38168) {
        const { pc22Bits } = cpu;
        const i = cpu.dataView.getUint16(93, true) + (pc22Bits ? 3 : 2);
        cpu.dataView.setUint16(93, i, true);
        cpu.pc = (cpu.data[i - 1] << 8) + cpu.data[i] - 1;
        if (pc22Bits) {
          cpu.pc |= cpu.data[i - 2] << 16;
        }
        cpu.cycles += pc22Bits ? 4 : 3;
        cpu.data[95] |= 128;
      } else if ((opcode & 61440) === 49152) {
        cpu.pc = cpu.pc + ((opcode & 2047) - (opcode & 2048 ? 2048 : 0));
        cpu.cycles++;
      } else if ((opcode & 65039) === 37895) {
        const d = cpu.data[(opcode & 496) >> 4];
        const r = d >>> 1 | (cpu.data[95] & 1) << 7;
        cpu.data[(opcode & 496) >> 4] = r;
        let sreg = cpu.data[95] & 224;
        sreg |= r ? 0 : 2;
        sreg |= 128 & r ? 4 : 0;
        sreg |= 1 & d ? 1 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg & 1 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 64512) === 2048) {
        const val1 = cpu.data[(opcode & 496) >> 4];
        const val2 = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        let sreg = cpu.data[95];
        const R = val1 - val2 - (sreg & 1);
        cpu.data[(opcode & 496) >> 4] = R;
        sreg = sreg & 192 | (!R && sreg >> 1 & 1 ? 2 : 0) | (val2 + (sreg & 1) > val1 ? 1 : 0);
        sreg |= 128 & R ? 4 : 0;
        sreg |= (val1 ^ val2) & (val1 ^ R) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= 1 & (~val1 & val2 | val2 & R | R & ~val1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 61440) === 16384) {
        const val1 = cpu.data[((opcode & 240) >> 4) + 16];
        const val2 = opcode & 15 | (opcode & 3840) >> 4;
        let sreg = cpu.data[95];
        const R = val1 - val2 - (sreg & 1);
        cpu.data[((opcode & 240) >> 4) + 16] = R;
        sreg = sreg & 192 | (!R && sreg >> 1 & 1 ? 2 : 0) | (val2 + (sreg & 1) > val1 ? 1 : 0);
        sreg |= 128 & R ? 4 : 0;
        sreg |= (val1 ^ val2) & (val1 ^ R) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= 1 & (~val1 & val2 | val2 & R | R & ~val1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65280) === 39424) {
        const target = ((opcode & 248) >> 3) + 32;
        const mask = 1 << (opcode & 7);
        cpu.writeData(target, cpu.readData(target) | mask, mask);
        cpu.cycles++;
      } else if ((opcode & 65280) === 39168) {
        const value = cpu.readData(((opcode & 248) >> 3) + 32);
        if (!(value & 1 << (opcode & 7))) {
          const nextOpcode = cpu.progMem[cpu.pc + 1];
          const skipSize = isTwoWordInstruction(nextOpcode) ? 2 : 1;
          cpu.cycles += skipSize;
          cpu.pc += skipSize;
        }
      } else if ((opcode & 65280) === 39680) {
        const value = cpu.readData(((opcode & 248) >> 3) + 32);
        if (value & 1 << (opcode & 7)) {
          const nextOpcode = cpu.progMem[cpu.pc + 1];
          const skipSize = isTwoWordInstruction(nextOpcode) ? 2 : 1;
          cpu.cycles += skipSize;
          cpu.pc += skipSize;
        }
      } else if ((opcode & 65280) === 38656) {
        const i = 2 * ((opcode & 48) >> 4) + 24;
        const a = cpu.dataView.getUint16(i, true);
        const l = opcode & 15 | (opcode & 192) >> 2;
        const R = a - l;
        cpu.dataView.setUint16(i, R, true);
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 32768 & R ? 4 : 0;
        sreg |= a & ~R & 32768 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= l > a ? 1 : 0;
        sreg |= 1 & (~a & l | l & R | R & ~a) ? 32 : 0;
        cpu.data[95] = sreg;
        cpu.cycles++;
      } else if ((opcode & 65032) === 64512) {
        if (!(cpu.data[(opcode & 496) >> 4] & 1 << (opcode & 7))) {
          const nextOpcode = cpu.progMem[cpu.pc + 1];
          const skipSize = isTwoWordInstruction(nextOpcode) ? 2 : 1;
          cpu.cycles += skipSize;
          cpu.pc += skipSize;
        }
      } else if ((opcode & 65032) === 65024) {
        if (cpu.data[(opcode & 496) >> 4] & 1 << (opcode & 7)) {
          const nextOpcode = cpu.progMem[cpu.pc + 1];
          const skipSize = isTwoWordInstruction(nextOpcode) ? 2 : 1;
          cpu.cycles += skipSize;
          cpu.pc += skipSize;
        }
      } else if (opcode === 38280) {
      } else if (opcode === 38376) {
      } else if (opcode === 38392) {
      } else if ((opcode & 65039) === 37376) {
        const value = cpu.data[(opcode & 496) >> 4];
        const addr = cpu.progMem[cpu.pc + 1];
        cpu.writeData(addr, value);
        cpu.pc++;
        cpu.cycles++;
      } else if ((opcode & 65039) === 37388) {
        cpu.writeData(cpu.dataView.getUint16(26, true), cpu.data[(opcode & 496) >> 4]);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37389) {
        const x = cpu.dataView.getUint16(26, true);
        cpu.writeData(x, cpu.data[(opcode & 496) >> 4]);
        cpu.dataView.setUint16(26, x + 1, true);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37390) {
        const i = cpu.data[(opcode & 496) >> 4];
        const x = cpu.dataView.getUint16(26, true) - 1;
        cpu.dataView.setUint16(26, x, true);
        cpu.writeData(x, i);
        cpu.cycles++;
      } else if ((opcode & 65039) === 33288) {
        cpu.writeData(cpu.dataView.getUint16(28, true), cpu.data[(opcode & 496) >> 4]);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37385) {
        const i = cpu.data[(opcode & 496) >> 4];
        const y = cpu.dataView.getUint16(28, true);
        cpu.writeData(y, i);
        cpu.dataView.setUint16(28, y + 1, true);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37386) {
        const i = cpu.data[(opcode & 496) >> 4];
        const y = cpu.dataView.getUint16(28, true) - 1;
        cpu.dataView.setUint16(28, y, true);
        cpu.writeData(y, i);
        cpu.cycles++;
      } else if ((opcode & 53768) === 33288 && opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8) {
        cpu.writeData(cpu.dataView.getUint16(28, true) + (opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8), cpu.data[(opcode & 496) >> 4]);
        cpu.cycles++;
      } else if ((opcode & 65039) === 33280) {
        cpu.writeData(cpu.dataView.getUint16(30, true), cpu.data[(opcode & 496) >> 4]);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37377) {
        const z = cpu.dataView.getUint16(30, true);
        cpu.writeData(z, cpu.data[(opcode & 496) >> 4]);
        cpu.dataView.setUint16(30, z + 1, true);
        cpu.cycles++;
      } else if ((opcode & 65039) === 37378) {
        const i = cpu.data[(opcode & 496) >> 4];
        const z = cpu.dataView.getUint16(30, true) - 1;
        cpu.dataView.setUint16(30, z, true);
        cpu.writeData(z, i);
        cpu.cycles++;
      } else if ((opcode & 53768) === 33280 && opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8) {
        cpu.writeData(cpu.dataView.getUint16(30, true) + (opcode & 7 | (opcode & 3072) >> 7 | (opcode & 8192) >> 8), cpu.data[(opcode & 496) >> 4]);
        cpu.cycles++;
      } else if ((opcode & 64512) === 6144) {
        const val1 = cpu.data[(opcode & 496) >> 4];
        const val2 = cpu.data[opcode & 15 | (opcode & 512) >> 5];
        const R = val1 - val2;
        cpu.data[(opcode & 496) >> 4] = R;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= (val1 ^ val2) & (val1 ^ R) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= val2 > val1 ? 1 : 0;
        sreg |= 1 & (~val1 & val2 | val2 & R | R & ~val1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 61440) === 20480) {
        const val1 = cpu.data[((opcode & 240) >> 4) + 16];
        const val2 = opcode & 15 | (opcode & 3840) >> 4;
        const R = val1 - val2;
        cpu.data[((opcode & 240) >> 4) + 16] = R;
        let sreg = cpu.data[95] & 192;
        sreg |= R ? 0 : 2;
        sreg |= 128 & R ? 4 : 0;
        sreg |= (val1 ^ val2) & (val1 ^ R) & 128 ? 8 : 0;
        sreg |= sreg >> 2 & 1 ^ sreg >> 3 & 1 ? 16 : 0;
        sreg |= val2 > val1 ? 1 : 0;
        sreg |= 1 & (~val1 & val2 | val2 & R | R & ~val1) ? 32 : 0;
        cpu.data[95] = sreg;
      } else if ((opcode & 65039) === 37890) {
        const d = (opcode & 496) >> 4;
        const i = cpu.data[d];
        cpu.data[d] = (15 & i) << 4 | (240 & i) >>> 4;
      } else if (opcode === 38312) {
        cpu.onWatchdogReset();
      } else if ((opcode & 65039) === 37380) {
        const r = (opcode & 496) >> 4;
        const val1 = cpu.data[r];
        const val2 = cpu.data[cpu.dataView.getUint16(30, true)];
        cpu.data[cpu.dataView.getUint16(30, true)] = val1;
        cpu.data[r] = val2;
      }
      cpu.pc = (cpu.pc + 1) % cpu.progMem.length;
      cpu.cycles++;
    }
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/adc.js
var require_adc = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/adc.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRADC = exports.adcConfig = exports.atmega328Channels = exports.ADCMuxInputType = exports.ADCReference = void 0;
    var ADCReference;
    (function(ADCReference2) {
      ADCReference2[ADCReference2["AVCC"] = 0] = "AVCC";
      ADCReference2[ADCReference2["AREF"] = 1] = "AREF";
      ADCReference2[ADCReference2["Internal1V1"] = 2] = "Internal1V1";
      ADCReference2[ADCReference2["Internal2V56"] = 3] = "Internal2V56";
      ADCReference2[ADCReference2["Reserved"] = 4] = "Reserved";
    })(ADCReference || (exports.ADCReference = ADCReference = {}));
    var ADCMuxInputType;
    (function(ADCMuxInputType2) {
      ADCMuxInputType2[ADCMuxInputType2["SingleEnded"] = 0] = "SingleEnded";
      ADCMuxInputType2[ADCMuxInputType2["Differential"] = 1] = "Differential";
      ADCMuxInputType2[ADCMuxInputType2["Constant"] = 2] = "Constant";
      ADCMuxInputType2[ADCMuxInputType2["Temperature"] = 3] = "Temperature";
    })(ADCMuxInputType || (exports.ADCMuxInputType = ADCMuxInputType = {}));
    exports.atmega328Channels = {
      0: { type: ADCMuxInputType.SingleEnded, channel: 0 },
      1: { type: ADCMuxInputType.SingleEnded, channel: 1 },
      2: { type: ADCMuxInputType.SingleEnded, channel: 2 },
      3: { type: ADCMuxInputType.SingleEnded, channel: 3 },
      4: { type: ADCMuxInputType.SingleEnded, channel: 4 },
      5: { type: ADCMuxInputType.SingleEnded, channel: 5 },
      6: { type: ADCMuxInputType.SingleEnded, channel: 6 },
      7: { type: ADCMuxInputType.SingleEnded, channel: 7 },
      8: { type: ADCMuxInputType.Temperature },
      14: { type: ADCMuxInputType.Constant, voltage: 1.1 },
      15: { type: ADCMuxInputType.Constant, voltage: 0 }
    };
    var fallbackMuxInput = {
      type: ADCMuxInputType.Constant,
      voltage: 0
    };
    exports.adcConfig = {
      ADMUX: 124,
      ADCSRA: 122,
      ADCSRB: 123,
      ADCL: 120,
      ADCH: 121,
      DIDR0: 126,
      adcInterrupt: 42,
      numChannels: 8,
      muxInputMask: 15,
      muxChannels: exports.atmega328Channels,
      adcReferences: [
        ADCReference.AREF,
        ADCReference.AVCC,
        ADCReference.Reserved,
        ADCReference.Internal1V1
      ]
    };
    var ADPS_MASK = 7;
    var ADIE = 8;
    var ADIF = 16;
    var ADSC = 64;
    var ADEN = 128;
    var MUX_MASK = 31;
    var ADLAR = 32;
    var MUX5 = 8;
    var REFS2 = 8;
    var REFS_MASK = 3;
    var REFS_SHIFT = 6;
    var AVRADC2 = class {
      constructor(cpu, config) {
        this.cpu = cpu;
        this.config = config;
        this.channelValues = new Array(this.config.numChannels);
        this.avcc = 5;
        this.aref = 5;
        this.onADCRead = (input) => {
          var _a;
          let voltage = 0;
          switch (input.type) {
            case ADCMuxInputType.Constant:
              voltage = input.voltage;
              break;
            case ADCMuxInputType.SingleEnded:
              voltage = (_a = this.channelValues[input.channel]) !== null && _a !== void 0 ? _a : 0;
              break;
            case ADCMuxInputType.Differential:
              voltage = input.gain * ((this.channelValues[input.positiveChannel] || 0) - (this.channelValues[input.negativeChannel] || 0));
              break;
            case ADCMuxInputType.Temperature:
              voltage = 0.378125;
              break;
          }
          const rawValue = voltage / this.referenceVoltage * 1024;
          const result = Math.min(Math.max(Math.floor(rawValue), 0), 1023);
          this.cpu.addClockEvent(() => this.completeADCRead(result), this.sampleCycles);
        };
        this.converting = false;
        this.conversionCycles = 25;
        this.ADC = {
          address: this.config.adcInterrupt,
          flagRegister: this.config.ADCSRA,
          flagMask: ADIF,
          enableRegister: this.config.ADCSRA,
          enableMask: ADIE
        };
        cpu.writeHooks[config.ADCSRA] = (value, oldValue) => {
          var _a;
          if (value & ADEN && !(oldValue & ADEN)) {
            this.conversionCycles = 25;
          }
          cpu.data[config.ADCSRA] = value;
          cpu.updateInterruptEnable(this.ADC, value);
          if (!this.converting && value & ADSC) {
            if (!(value & ADEN)) {
              this.cpu.addClockEvent(() => this.completeADCRead(0), this.sampleCycles);
              return true;
            }
            let channel = this.cpu.data[this.config.ADMUX] & MUX_MASK;
            if (cpu.data[config.ADCSRB] & MUX5) {
              channel |= 32;
            }
            channel &= config.muxInputMask;
            const muxInput = (_a = config.muxChannels[channel]) !== null && _a !== void 0 ? _a : fallbackMuxInput;
            this.converting = true;
            this.onADCRead(muxInput);
            return true;
          }
        };
      }
      completeADCRead(value) {
        const { ADCL, ADCH, ADMUX, ADCSRA } = this.config;
        this.converting = false;
        this.conversionCycles = 13;
        if (this.cpu.data[ADMUX] & ADLAR) {
          this.cpu.data[ADCL] = value << 6 & 255;
          this.cpu.data[ADCH] = value >> 2;
        } else {
          this.cpu.data[ADCL] = value & 255;
          this.cpu.data[ADCH] = value >> 8 & 3;
        }
        this.cpu.data[ADCSRA] &= ~ADSC;
        this.cpu.setInterruptFlag(this.ADC);
      }
      get prescaler() {
        const { ADCSRA } = this.config;
        const adcsra = this.cpu.data[ADCSRA];
        const adps = adcsra & ADPS_MASK;
        switch (adps) {
          case 0:
          case 1:
            return 2;
          case 2:
            return 4;
          case 3:
            return 8;
          case 4:
            return 16;
          case 5:
            return 32;
          case 6:
            return 64;
          case 7:
          default:
            return 128;
        }
      }
      get referenceVoltageType() {
        var _a;
        const { ADMUX, adcReferences } = this.config;
        let refs = this.cpu.data[ADMUX] >> REFS_SHIFT & REFS_MASK;
        if (adcReferences.length > 4 && this.cpu.data[ADMUX] & REFS2) {
          refs |= 4;
        }
        return (_a = adcReferences[refs]) !== null && _a !== void 0 ? _a : ADCReference.Reserved;
      }
      get referenceVoltage() {
        switch (this.referenceVoltageType) {
          case ADCReference.AVCC:
            return this.avcc;
          case ADCReference.AREF:
            return this.aref;
          case ADCReference.Internal1V1:
            return 1.1;
          case ADCReference.Internal2V56:
            return 2.56;
          default:
            return this.avcc;
        }
      }
      get sampleCycles() {
        return this.conversionCycles * this.prescaler;
      }
    };
    exports.AVRADC = AVRADC2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/clock.js
var require_clock = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/clock.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRClock = exports.clockConfig = void 0;
    var CLKPCE = 128;
    exports.clockConfig = {
      CLKPR: 97
    };
    var prescalers = [
      1,
      2,
      4,
      8,
      16,
      32,
      64,
      128,
      256,
      // The following values are "reserved" according to the datasheet, so we measured
      // with a scope to figure them out (on ATmega328p)
      2,
      4,
      8,
      16,
      32,
      64,
      128
    ];
    var AVRClock2 = class {
      constructor(cpu, baseFreqHz, config = exports.clockConfig) {
        this.cpu = cpu;
        this.baseFreqHz = baseFreqHz;
        this.config = config;
        this.clockEnabledCycles = 0;
        this.prescalerValue = 1;
        this.cyclesDelta = 0;
        this.cpu.writeHooks[this.config.CLKPR] = (clkpr) => {
          if ((!this.clockEnabledCycles || this.clockEnabledCycles < cpu.cycles) && clkpr === CLKPCE) {
            this.clockEnabledCycles = this.cpu.cycles + 4;
          } else if (this.clockEnabledCycles && this.clockEnabledCycles >= cpu.cycles) {
            this.clockEnabledCycles = 0;
            const index = clkpr & 15;
            const oldPrescaler = this.prescalerValue;
            this.prescalerValue = prescalers[index];
            this.cpu.data[this.config.CLKPR] = index;
            if (oldPrescaler !== this.prescalerValue) {
              this.cyclesDelta = (cpu.cycles + this.cyclesDelta) * (oldPrescaler / this.prescalerValue) - cpu.cycles;
            }
          }
          return true;
        };
      }
      get frequency() {
        return this.baseFreqHz / this.prescalerValue;
      }
      get prescaler() {
        return this.prescalerValue;
      }
      get timeNanos() {
        return (this.cpu.cycles + this.cyclesDelta) / this.frequency * 1e9;
      }
      get timeMicros() {
        return (this.cpu.cycles + this.cyclesDelta) / this.frequency * 1e6;
      }
      get timeMillis() {
        return (this.cpu.cycles + this.cyclesDelta) / this.frequency * 1e3;
      }
    };
    exports.AVRClock = AVRClock2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/eeprom.js
var require_eeprom = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/eeprom.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVREEPROM = exports.eepromConfig = exports.EEPROMMemoryBackend = void 0;
    var EEPROMMemoryBackend2 = class {
      constructor(size) {
        this.memory = new Uint8Array(size);
        this.memory.fill(255);
      }
      readMemory(addr) {
        return this.memory[addr];
      }
      writeMemory(addr, value) {
        this.memory[addr] &= value;
      }
      eraseMemory(addr) {
        this.memory[addr] = 255;
      }
    };
    exports.EEPROMMemoryBackend = EEPROMMemoryBackend2;
    exports.eepromConfig = {
      eepromReadyInterrupt: 44,
      EECR: 63,
      EEDR: 64,
      EEARL: 65,
      EEARH: 66,
      eraseCycles: 28800,
      // 1.8ms at 16MHz
      writeCycles: 28800
      // 1.8ms at 16MHz
    };
    var EERE = 1 << 0;
    var EEPE = 1 << 1;
    var EEMPE = 1 << 2;
    var EERIE = 1 << 3;
    var EEPM0 = 1 << 4;
    var EEPM1 = 1 << 5;
    var EECR_WRITE_MASK = EEPE | EEMPE | EERIE | EEPM0 | EEPM1;
    var AVREEPROM2 = class {
      constructor(cpu, backend, config = exports.eepromConfig) {
        this.cpu = cpu;
        this.backend = backend;
        this.config = config;
        this.writeEnabledCycles = 0;
        this.writeCompleteCycles = 0;
        this.EER = {
          address: this.config.eepromReadyInterrupt,
          flagRegister: this.config.EECR,
          flagMask: EEPE,
          enableRegister: this.config.EECR,
          enableMask: EERIE,
          constant: true,
          inverseFlag: true
        };
        this.cpu.writeHooks[this.config.EECR] = (eecr) => {
          const { EEARH, EEARL, EECR, EEDR } = this.config;
          const addr = this.cpu.data[EEARH] << 8 | this.cpu.data[EEARL];
          this.cpu.data[EECR] = this.cpu.data[EECR] & ~EECR_WRITE_MASK | eecr & EECR_WRITE_MASK;
          this.cpu.updateInterruptEnable(this.EER, eecr);
          if (eecr & EERE) {
            this.cpu.clearInterrupt(this.EER);
          }
          if (eecr & EEMPE) {
            const eempeCycles = 4;
            this.writeEnabledCycles = this.cpu.cycles + eempeCycles;
            this.cpu.addClockEvent(() => {
              this.cpu.data[EECR] &= ~EEMPE;
            }, eempeCycles);
          }
          if (eecr & EERE) {
            this.cpu.data[EEDR] = this.backend.readMemory(addr);
            this.cpu.cycles += 4;
            return true;
          }
          if (eecr & EEPE) {
            if (this.cpu.cycles >= this.writeEnabledCycles) {
              this.cpu.data[EECR] &= ~EEPE;
              return true;
            }
            if (this.cpu.cycles < this.writeCompleteCycles) {
              return true;
            }
            const eedr = this.cpu.data[EEDR];
            this.writeCompleteCycles = this.cpu.cycles;
            if (!(eecr & EEPM1)) {
              this.backend.eraseMemory(addr);
              this.writeCompleteCycles += this.config.eraseCycles;
            }
            if (!(eecr & EEPM0)) {
              this.backend.writeMemory(addr, eedr);
              this.writeCompleteCycles += this.config.writeCycles;
            }
            this.cpu.data[EECR] |= EEPE;
            this.cpu.addClockEvent(() => {
              this.cpu.setInterruptFlag(this.EER);
            }, this.writeCompleteCycles - this.cpu.cycles);
            this.cpu.cycles += 2;
          }
          return true;
        };
      }
    };
    exports.AVREEPROM = AVREEPROM2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/gpio.js
var require_gpio = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/gpio.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRIOPort = exports.PinOverrideMode = exports.PinState = exports.portLConfig = exports.portKConfig = exports.portJConfig = exports.portHConfig = exports.portGConfig = exports.portFConfig = exports.portEConfig = exports.portDConfig = exports.portCConfig = exports.portBConfig = exports.portAConfig = exports.PCINT2 = exports.PCINT1 = exports.PCINT0 = exports.INT1 = exports.INT0 = void 0;
    exports.INT0 = {
      EICR: 105,
      EIMSK: 61,
      EIFR: 60,
      index: 0,
      iscOffset: 0,
      interrupt: 2
    };
    exports.INT1 = {
      EICR: 105,
      EIMSK: 61,
      EIFR: 60,
      index: 1,
      iscOffset: 2,
      interrupt: 4
    };
    exports.PCINT0 = {
      PCIE: 0,
      PCICR: 104,
      PCIFR: 59,
      PCMSK: 107,
      pinChangeInterrupt: 6,
      mask: 255,
      offset: 0
    };
    exports.PCINT1 = {
      PCIE: 1,
      PCICR: 104,
      PCIFR: 59,
      PCMSK: 108,
      pinChangeInterrupt: 8,
      mask: 255,
      offset: 0
    };
    exports.PCINT2 = {
      PCIE: 2,
      PCICR: 104,
      PCIFR: 59,
      PCMSK: 109,
      pinChangeInterrupt: 10,
      mask: 255,
      offset: 0
    };
    exports.portAConfig = {
      PIN: 32,
      DDR: 33,
      PORT: 34,
      externalInterrupts: []
    };
    exports.portBConfig = {
      PIN: 35,
      DDR: 36,
      PORT: 37,
      // Interrupt settings
      pinChange: exports.PCINT0,
      externalInterrupts: []
    };
    exports.portCConfig = {
      PIN: 38,
      DDR: 39,
      PORT: 40,
      // Interrupt settings
      pinChange: exports.PCINT1,
      externalInterrupts: []
    };
    exports.portDConfig = {
      PIN: 41,
      DDR: 42,
      PORT: 43,
      // Interrupt settings
      pinChange: exports.PCINT2,
      externalInterrupts: [null, null, exports.INT0, exports.INT1]
    };
    exports.portEConfig = {
      PIN: 44,
      DDR: 45,
      PORT: 46,
      externalInterrupts: []
    };
    exports.portFConfig = {
      PIN: 47,
      DDR: 48,
      PORT: 49,
      externalInterrupts: []
    };
    exports.portGConfig = {
      PIN: 50,
      DDR: 51,
      PORT: 52,
      externalInterrupts: []
    };
    exports.portHConfig = {
      PIN: 256,
      DDR: 257,
      PORT: 258,
      externalInterrupts: []
    };
    exports.portJConfig = {
      PIN: 259,
      DDR: 260,
      PORT: 261,
      externalInterrupts: []
    };
    exports.portKConfig = {
      PIN: 262,
      DDR: 263,
      PORT: 264,
      externalInterrupts: []
    };
    exports.portLConfig = {
      PIN: 265,
      DDR: 266,
      PORT: 267,
      externalInterrupts: []
    };
    var PinState;
    (function(PinState2) {
      PinState2[PinState2["Low"] = 0] = "Low";
      PinState2[PinState2["High"] = 1] = "High";
      PinState2[PinState2["Input"] = 2] = "Input";
      PinState2[PinState2["InputPullUp"] = 3] = "InputPullUp";
    })(PinState || (exports.PinState = PinState = {}));
    var PinOverrideMode;
    (function(PinOverrideMode2) {
      PinOverrideMode2[PinOverrideMode2["None"] = 0] = "None";
      PinOverrideMode2[PinOverrideMode2["Enable"] = 1] = "Enable";
      PinOverrideMode2[PinOverrideMode2["Set"] = 2] = "Set";
      PinOverrideMode2[PinOverrideMode2["Clear"] = 3] = "Clear";
      PinOverrideMode2[PinOverrideMode2["Toggle"] = 4] = "Toggle";
    })(PinOverrideMode || (exports.PinOverrideMode = PinOverrideMode = {}));
    var InterruptMode;
    (function(InterruptMode2) {
      InterruptMode2[InterruptMode2["LowLevel"] = 0] = "LowLevel";
      InterruptMode2[InterruptMode2["Change"] = 1] = "Change";
      InterruptMode2[InterruptMode2["FallingEdge"] = 2] = "FallingEdge";
      InterruptMode2[InterruptMode2["RisingEdge"] = 3] = "RisingEdge";
    })(InterruptMode || (InterruptMode = {}));
    var AVRIOPort2 = class {
      constructor(cpu, portConfig) {
        var _a, _b, _c, _d;
        this.cpu = cpu;
        this.portConfig = portConfig;
        this.externalClockListeners = [];
        this.listeners = [];
        this.pinValue = 0;
        this.overrideMask = 255;
        this.overrideValue = 0;
        this.lastValue = 0;
        this.lastDdr = 0;
        this.lastPin = 0;
        this.openCollector = 0;
        cpu.gpioPorts.add(this);
        cpu.gpioByPort[portConfig.PORT] = this;
        cpu.writeHooks[portConfig.DDR] = (value) => {
          const portValue = cpu.data[portConfig.PORT];
          cpu.data[portConfig.DDR] = value;
          this.writeGpio(portValue, value);
          this.updatePinRegister(value);
          return true;
        };
        cpu.writeHooks[portConfig.PORT] = (value) => {
          const ddrMask = cpu.data[portConfig.DDR];
          cpu.data[portConfig.PORT] = value;
          this.writeGpio(value, ddrMask);
          this.updatePinRegister(ddrMask);
          return true;
        };
        cpu.writeHooks[portConfig.PIN] = (value, oldValue, addr, mask) => {
          const oldPortValue = cpu.data[portConfig.PORT];
          const ddrMask = cpu.data[portConfig.DDR];
          const portValue = oldPortValue ^ value & mask;
          cpu.data[portConfig.PORT] = portValue;
          this.writeGpio(portValue, ddrMask);
          this.updatePinRegister(ddrMask);
          return true;
        };
        const { externalInterrupts } = portConfig;
        this.externalInts = externalInterrupts.map((externalConfig) => externalConfig ? {
          address: externalConfig.interrupt,
          flagRegister: externalConfig.EIFR,
          flagMask: 1 << externalConfig.index,
          enableRegister: externalConfig.EIMSK,
          enableMask: 1 << externalConfig.index
        } : null);
        const EICR = new Set(externalInterrupts.map((item) => item === null || item === void 0 ? void 0 : item.EICR));
        for (const EICRx of EICR) {
          this.attachInterruptHook(EICRx || 0);
        }
        const EIMSK = (_b = (_a = externalInterrupts.find((item) => item && item.EIMSK)) === null || _a === void 0 ? void 0 : _a.EIMSK) !== null && _b !== void 0 ? _b : 0;
        this.attachInterruptHook(EIMSK, "mask");
        const EIFR = (_d = (_c = externalInterrupts.find((item) => item && item.EIFR)) === null || _c === void 0 ? void 0 : _c.EIFR) !== null && _d !== void 0 ? _d : 0;
        this.attachInterruptHook(EIFR, "flag");
        const { pinChange } = portConfig;
        this.PCINT = pinChange ? {
          address: pinChange.pinChangeInterrupt,
          flagRegister: pinChange.PCIFR,
          flagMask: 1 << pinChange.PCIE,
          enableRegister: pinChange.PCICR,
          enableMask: 1 << pinChange.PCIE
        } : null;
        if (pinChange) {
          const { PCIFR, PCMSK } = pinChange;
          cpu.writeHooks[PCIFR] = (value) => {
            for (const gpio of this.cpu.gpioPorts) {
              const { PCINT } = gpio;
              if (PCINT) {
                cpu.clearInterruptByFlag(PCINT, value);
              }
            }
            return true;
          };
          cpu.writeHooks[PCMSK] = (value) => {
            cpu.data[PCMSK] = value;
            for (const gpio of this.cpu.gpioPorts) {
              const { PCINT } = gpio;
              if (PCINT) {
                cpu.updateInterruptEnable(PCINT, value);
              }
            }
            return true;
          };
        }
      }
      addListener(listener) {
        this.listeners.push(listener);
      }
      removeListener(listener) {
        this.listeners = this.listeners.filter((l) => l !== listener);
      }
      /**
       * Get the state of a given GPIO pin
       *
       * @param index Pin index to return from 0 to 7
       * @returns PinState.Low or PinState.High if the pin is set to output, PinState.Input if the pin is set
       *   to input, and PinState.InputPullUp if the pin is set to input and the internal pull-up resistor has
       *   been enabled.
       */
      pinState(index) {
        const ddr = this.cpu.data[this.portConfig.DDR];
        const port = this.cpu.data[this.portConfig.PORT];
        const bitMask = 1 << index;
        const openState = port & bitMask ? PinState.InputPullUp : PinState.Input;
        const highValue = this.openCollector & bitMask ? openState : PinState.High;
        if (ddr & bitMask) {
          return this.lastValue & bitMask ? highValue : PinState.Low;
        } else {
          return openState;
        }
      }
      /**
       * Sets the input value for the given pin. This is the value that
       * will be returned when reading from the PIN register.
       */
      setPin(index, value) {
        const bitMask = 1 << index;
        this.pinValue &= ~bitMask;
        if (value) {
          this.pinValue |= bitMask;
        }
        this.updatePinRegister(this.cpu.data[this.portConfig.DDR]);
      }
      /**
       * Internal method - do not call this directly!
       * Used by the timer compare output units to override GPIO pins.
       */
      timerOverridePin(pin, mode) {
        const { cpu, portConfig } = this;
        const pinMask = 1 << pin;
        if (mode === PinOverrideMode.None) {
          this.overrideMask |= pinMask;
          this.overrideValue &= ~pinMask;
        } else {
          this.overrideMask &= ~pinMask;
          switch (mode) {
            case PinOverrideMode.Enable:
              this.overrideValue &= ~pinMask;
              this.overrideValue |= cpu.data[portConfig.PORT] & pinMask;
              break;
            case PinOverrideMode.Set:
              this.overrideValue |= pinMask;
              break;
            case PinOverrideMode.Clear:
              this.overrideValue &= ~pinMask;
              break;
            case PinOverrideMode.Toggle:
              this.overrideValue ^= pinMask;
              break;
          }
        }
        const ddrMask = cpu.data[portConfig.DDR];
        this.writeGpio(cpu.data[portConfig.PORT], ddrMask);
        this.updatePinRegister(ddrMask);
      }
      updatePinRegister(ddr) {
        var _a, _b;
        const newPin = this.pinValue & ~ddr | this.lastValue & ddr;
        this.cpu.data[this.portConfig.PIN] = newPin;
        if (this.lastPin !== newPin) {
          for (let index = 0; index < 8; index++) {
            if ((newPin & 1 << index) !== (this.lastPin & 1 << index)) {
              const value = !!(newPin & 1 << index);
              this.toggleInterrupt(index, value);
              (_b = (_a = this.externalClockListeners)[index]) === null || _b === void 0 ? void 0 : _b.call(_a, value);
            }
          }
          this.lastPin = newPin;
        }
      }
      toggleInterrupt(pin, risingEdge) {
        const { cpu, portConfig, externalInts, PCINT } = this;
        const { externalInterrupts, pinChange } = portConfig;
        const externalConfig = externalInterrupts[pin];
        const external = externalInts[pin];
        if (external && externalConfig) {
          const { EIMSK, index, EICR, iscOffset } = externalConfig;
          if (cpu.data[EIMSK] & 1 << index) {
            const configuration = cpu.data[EICR] >> iscOffset & 3;
            let generateInterrupt = false;
            external.constant = false;
            switch (configuration) {
              case InterruptMode.LowLevel:
                generateInterrupt = !risingEdge;
                external.constant = true;
                break;
              case InterruptMode.Change:
                generateInterrupt = true;
                break;
              case InterruptMode.FallingEdge:
                generateInterrupt = !risingEdge;
                break;
              case InterruptMode.RisingEdge:
                generateInterrupt = risingEdge;
                break;
            }
            if (generateInterrupt) {
              cpu.setInterruptFlag(external);
            } else if (external.constant) {
              cpu.clearInterrupt(external, true);
            }
          }
        }
        if (pinChange && PCINT && pinChange.mask & 1 << pin) {
          const { PCMSK } = pinChange;
          if (cpu.data[PCMSK] & 1 << pin + pinChange.offset) {
            cpu.setInterruptFlag(PCINT);
          }
        }
      }
      attachInterruptHook(register, registerType = "other") {
        if (!register) {
          return;
        }
        const { cpu } = this;
        cpu.writeHooks[register] = (value) => {
          if (registerType !== "flag") {
            cpu.data[register] = value;
          }
          for (const gpio of cpu.gpioPorts) {
            for (const external of gpio.externalInts) {
              if (external && registerType === "mask") {
                cpu.updateInterruptEnable(external, value);
              }
              if (external && !external.constant && registerType === "flag") {
                cpu.clearInterruptByFlag(external, value);
              }
            }
            gpio.checkExternalInterrupts();
          }
          return true;
        };
      }
      checkExternalInterrupts() {
        const { cpu } = this;
        const { externalInterrupts } = this.portConfig;
        for (let pin = 0; pin < 8; pin++) {
          const external = externalInterrupts[pin];
          if (!external) {
            continue;
          }
          const pinValue = !!(this.lastPin & 1 << pin);
          const { EIFR, EIMSK, index, EICR, iscOffset, interrupt } = external;
          if (!(cpu.data[EIMSK] & 1 << index) || pinValue) {
            continue;
          }
          const configuration = cpu.data[EICR] >> iscOffset & 3;
          if (configuration === InterruptMode.LowLevel) {
            cpu.queueInterrupt({
              address: interrupt,
              flagRegister: EIFR,
              flagMask: 1 << index,
              enableRegister: EIMSK,
              enableMask: 1 << index,
              constant: true
            });
          }
        }
      }
      writeGpio(value, ddr) {
        const newValue = (value & this.overrideMask | this.overrideValue) & ddr | value & ~ddr;
        const prevValue = this.lastValue;
        if (newValue !== prevValue || ddr !== this.lastDdr) {
          this.lastValue = newValue;
          this.lastDdr = ddr;
          for (const listener of this.listeners) {
            listener(newValue, prevValue);
          }
        }
      }
    };
    exports.AVRIOPort = AVRIOPort2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/spi.js
var require_spi = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/spi.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRSPI = exports.spiConfig = void 0;
    var SPCR_SPIE = 128;
    var SPCR_SPE = 64;
    var SPCR_DORD = 32;
    var SPCR_MSTR = 16;
    var SPCR_CPOL = 8;
    var SPCR_CPHA = 4;
    var SPCR_SPR1 = 2;
    var SPCR_SPR0 = 1;
    var SPSR_SPR_MASK = SPCR_SPR1 | SPCR_SPR0;
    var SPSR_SPIF = 128;
    var SPSR_WCOL = 64;
    var SPSR_SPI2X = 1;
    exports.spiConfig = {
      spiInterrupt: 34,
      SPCR: 76,
      SPSR: 77,
      SPDR: 78
    };
    var bitsPerByte = 8;
    var AVRSPI2 = class {
      constructor(cpu, config, freqHz) {
        this.cpu = cpu;
        this.config = config;
        this.freqHz = freqHz;
        this.onTransfer = () => 0;
        this.onByte = (value) => {
          const valueIn = this.onTransfer(value);
          this.cpu.addClockEvent(() => this.completeTransfer(valueIn), this.transferCycles);
        };
        this.transmissionActive = false;
        this.SPI = {
          address: this.config.spiInterrupt,
          flagRegister: this.config.SPSR,
          flagMask: SPSR_SPIF,
          enableRegister: this.config.SPCR,
          enableMask: SPCR_SPIE
        };
        const { SPCR, SPSR, SPDR } = config;
        cpu.writeHooks[SPDR] = (value) => {
          if (!(cpu.data[SPCR] & SPCR_SPE)) {
            return;
          }
          if (this.transmissionActive) {
            cpu.data[SPSR] |= SPSR_WCOL;
            return true;
          }
          cpu.data[SPSR] &= ~SPSR_WCOL;
          this.cpu.clearInterrupt(this.SPI);
          this.transmissionActive = true;
          this.onByte(value);
          return true;
        };
        cpu.writeHooks[SPCR] = (value) => {
          this.cpu.updateInterruptEnable(this.SPI, value);
        };
        cpu.writeHooks[SPSR] = (value) => {
          this.cpu.data[SPSR] = value;
          this.cpu.clearInterruptByFlag(this.SPI, value);
        };
      }
      reset() {
        this.transmissionActive = false;
      }
      /**
       * Completes an SPI transaction. Call this method only from the `onByte` callback.
       *
       * @param receivedByte Byte read from the SPI MISO line.
       */
      completeTransfer(receivedByte) {
        const { SPDR } = this.config;
        this.cpu.data[SPDR] = receivedByte;
        this.cpu.setInterruptFlag(this.SPI);
        this.transmissionActive = false;
      }
      get isMaster() {
        return this.cpu.data[this.config.SPCR] & SPCR_MSTR ? true : false;
      }
      get dataOrder() {
        return this.cpu.data[this.config.SPCR] & SPCR_DORD ? "lsbFirst" : "msbFirst";
      }
      get spiMode() {
        const CPHA = this.cpu.data[this.config.SPCR] & SPCR_CPHA;
        const CPOL = this.cpu.data[this.config.SPCR] & SPCR_CPOL;
        return (CPHA ? 2 : 0) | (CPOL ? 1 : 0);
      }
      /**
       * The clock divider is only relevant for Master mode
       */
      get clockDivider() {
        const base = this.cpu.data[this.config.SPSR] & SPSR_SPI2X ? 2 : 4;
        switch (this.cpu.data[this.config.SPCR] & SPSR_SPR_MASK) {
          case 0:
            return base;
          case 1:
            return base * 4;
          case 2:
            return base * 16;
          case 3:
            return base * 32;
        }
        throw new Error("Invalid divider value!");
      }
      /** Number of cycles to complete a single byte SPI transaction */
      get transferCycles() {
        return this.clockDivider * bitsPerByte;
      }
      /**
       * The SPI freqeuncy is only relevant to Master mode.
       * In slave mode, the frequency can be as high as F(osc) / 4.
       */
      get spiFrequency() {
        return this.freqHz / this.clockDivider;
      }
    };
    exports.AVRSPI = AVRSPI2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/timer.js
var require_timer = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/timer.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRTimer = exports.timer2Config = exports.timer1Config = exports.timer0Config = void 0;
    var gpio_1 = require_gpio();
    var timer01Dividers = {
      0: 0,
      1: 1,
      2: 8,
      3: 64,
      4: 256,
      5: 1024,
      6: 0,
      // External clock - see ExternalClockMode
      7: 0
      // Ditto
    };
    var ExternalClockMode;
    (function(ExternalClockMode2) {
      ExternalClockMode2[ExternalClockMode2["FallingEdge"] = 6] = "FallingEdge";
      ExternalClockMode2[ExternalClockMode2["RisingEdge"] = 7] = "RisingEdge";
    })(ExternalClockMode || (ExternalClockMode = {}));
    var defaultTimerBits = {
      // TIFR bits
      TOV: 1,
      OCFA: 2,
      OCFB: 4,
      OCFC: 0,
      // Unused
      // TIMSK bits
      TOIE: 1,
      OCIEA: 2,
      OCIEB: 4,
      OCIEC: 0
      // Unused
    };
    exports.timer0Config = Object.assign({ bits: 8, captureInterrupt: 0, compAInterrupt: 28, compBInterrupt: 30, compCInterrupt: 0, ovfInterrupt: 32, TIFR: 53, OCRA: 71, OCRB: 72, OCRC: 0, ICR: 0, TCNT: 70, TCCRA: 68, TCCRB: 69, TCCRC: 0, TIMSK: 110, dividers: timer01Dividers, compPortA: gpio_1.portDConfig.PORT, compPinA: 6, compPortB: gpio_1.portDConfig.PORT, compPinB: 5, compPortC: 0, compPinC: 0, externalClockPort: gpio_1.portDConfig.PORT, externalClockPin: 4 }, defaultTimerBits);
    exports.timer1Config = Object.assign({ bits: 16, captureInterrupt: 20, compAInterrupt: 22, compBInterrupt: 24, compCInterrupt: 0, ovfInterrupt: 26, TIFR: 54, OCRA: 136, OCRB: 138, OCRC: 0, ICR: 134, TCNT: 132, TCCRA: 128, TCCRB: 129, TCCRC: 130, TIMSK: 111, dividers: timer01Dividers, compPortA: gpio_1.portBConfig.PORT, compPinA: 1, compPortB: gpio_1.portBConfig.PORT, compPinB: 2, compPortC: 0, compPinC: 0, externalClockPort: gpio_1.portDConfig.PORT, externalClockPin: 5 }, defaultTimerBits);
    exports.timer2Config = Object.assign({ bits: 8, captureInterrupt: 0, compAInterrupt: 14, compBInterrupt: 16, compCInterrupt: 0, ovfInterrupt: 18, TIFR: 55, OCRA: 179, OCRB: 180, OCRC: 0, ICR: 0, TCNT: 178, TCCRA: 176, TCCRB: 177, TCCRC: 0, TIMSK: 112, dividers: {
      0: 0,
      1: 1,
      2: 8,
      3: 32,
      4: 64,
      5: 128,
      6: 256,
      7: 1024
    }, compPortA: gpio_1.portBConfig.PORT, compPinA: 3, compPortB: gpio_1.portDConfig.PORT, compPinB: 3, compPortC: 0, compPinC: 0, externalClockPort: 0, externalClockPin: 0 }, defaultTimerBits);
    var TimerMode;
    (function(TimerMode2) {
      TimerMode2[TimerMode2["Normal"] = 0] = "Normal";
      TimerMode2[TimerMode2["PWMPhaseCorrect"] = 1] = "PWMPhaseCorrect";
      TimerMode2[TimerMode2["CTC"] = 2] = "CTC";
      TimerMode2[TimerMode2["FastPWM"] = 3] = "FastPWM";
      TimerMode2[TimerMode2["PWMPhaseFrequencyCorrect"] = 4] = "PWMPhaseFrequencyCorrect";
      TimerMode2[TimerMode2["Reserved"] = 5] = "Reserved";
    })(TimerMode || (TimerMode = {}));
    var TOVUpdateMode;
    (function(TOVUpdateMode2) {
      TOVUpdateMode2[TOVUpdateMode2["Max"] = 0] = "Max";
      TOVUpdateMode2[TOVUpdateMode2["Top"] = 1] = "Top";
      TOVUpdateMode2[TOVUpdateMode2["Bottom"] = 2] = "Bottom";
    })(TOVUpdateMode || (TOVUpdateMode = {}));
    var OCRUpdateMode;
    (function(OCRUpdateMode2) {
      OCRUpdateMode2[OCRUpdateMode2["Immediate"] = 0] = "Immediate";
      OCRUpdateMode2[OCRUpdateMode2["Top"] = 1] = "Top";
      OCRUpdateMode2[OCRUpdateMode2["Bottom"] = 2] = "Bottom";
    })(OCRUpdateMode || (OCRUpdateMode = {}));
    var TopOCRA = 1;
    var TopICR = 2;
    var OCToggle = 1;
    var { Normal, PWMPhaseCorrect, CTC, FastPWM, Reserved, PWMPhaseFrequencyCorrect } = TimerMode;
    var wgmModes8Bit = [
      /*0*/
      [Normal, 255, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*1*/
      [PWMPhaseCorrect, 255, OCRUpdateMode.Top, TOVUpdateMode.Bottom, 0],
      /*2*/
      [CTC, TopOCRA, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*3*/
      [FastPWM, 255, OCRUpdateMode.Bottom, TOVUpdateMode.Max, 0],
      /*4*/
      [Reserved, 255, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*5*/
      [PWMPhaseCorrect, TopOCRA, OCRUpdateMode.Top, TOVUpdateMode.Bottom, OCToggle],
      /*6*/
      [Reserved, 255, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*7*/
      [FastPWM, TopOCRA, OCRUpdateMode.Bottom, TOVUpdateMode.Top, OCToggle]
    ];
    var wgmModes16Bit = [
      /*0 */
      [Normal, 65535, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*1 */
      [PWMPhaseCorrect, 255, OCRUpdateMode.Top, TOVUpdateMode.Bottom, 0],
      /*2 */
      [PWMPhaseCorrect, 511, OCRUpdateMode.Top, TOVUpdateMode.Bottom, 0],
      /*3 */
      [PWMPhaseCorrect, 1023, OCRUpdateMode.Top, TOVUpdateMode.Bottom, 0],
      /*4 */
      [CTC, TopOCRA, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*5 */
      [FastPWM, 255, OCRUpdateMode.Bottom, TOVUpdateMode.Top, 0],
      /*6 */
      [FastPWM, 511, OCRUpdateMode.Bottom, TOVUpdateMode.Top, 0],
      /*7 */
      [FastPWM, 1023, OCRUpdateMode.Bottom, TOVUpdateMode.Top, 0],
      /*8 */
      [PWMPhaseFrequencyCorrect, TopICR, OCRUpdateMode.Bottom, TOVUpdateMode.Bottom, 0],
      /*9 */
      [PWMPhaseFrequencyCorrect, TopOCRA, OCRUpdateMode.Bottom, TOVUpdateMode.Bottom, OCToggle],
      /*10*/
      [PWMPhaseCorrect, TopICR, OCRUpdateMode.Top, TOVUpdateMode.Bottom, 0],
      /*11*/
      [PWMPhaseCorrect, TopOCRA, OCRUpdateMode.Top, TOVUpdateMode.Bottom, OCToggle],
      /*12*/
      [CTC, TopICR, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*13*/
      [Reserved, 65535, OCRUpdateMode.Immediate, TOVUpdateMode.Max, 0],
      /*14*/
      [FastPWM, TopICR, OCRUpdateMode.Bottom, TOVUpdateMode.Top, OCToggle],
      /*15*/
      [FastPWM, TopOCRA, OCRUpdateMode.Bottom, TOVUpdateMode.Top, OCToggle]
    ];
    function compToOverride(comp) {
      switch (comp) {
        case 1:
          return gpio_1.PinOverrideMode.Toggle;
        case 2:
          return gpio_1.PinOverrideMode.Clear;
        case 3:
          return gpio_1.PinOverrideMode.Set;
        default:
          return gpio_1.PinOverrideMode.Enable;
      }
    }
    var FOCA = 1 << 7;
    var FOCB = 1 << 6;
    var FOCC = 1 << 5;
    var AVRTimer2 = class {
      constructor(cpu, config) {
        this.cpu = cpu;
        this.config = config;
        this.MAX = this.config.bits === 16 ? 65535 : 255;
        this.lastCycle = 0;
        this.ocrA = 0;
        this.nextOcrA = 0;
        this.ocrB = 0;
        this.nextOcrB = 0;
        this.hasOCRC = this.config.OCRC > 0;
        this.ocrC = 0;
        this.nextOcrC = 0;
        this.ocrUpdateMode = OCRUpdateMode.Immediate;
        this.tovUpdateMode = TOVUpdateMode.Max;
        this.icr = 0;
        this.tcnt = 0;
        this.tcntNext = 0;
        this.tcntUpdated = false;
        this.updateDivider = false;
        this.countingUp = true;
        this.divider = 0;
        this.externalClockRisingEdge = false;
        this.highByteTemp = 0;
        this.OVF = {
          address: this.config.ovfInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.TOV,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.TOIE
        };
        this.OCFA = {
          address: this.config.compAInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.OCFA,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.OCIEA
        };
        this.OCFB = {
          address: this.config.compBInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.OCFB,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.OCIEB
        };
        this.OCFC = {
          address: this.config.compCInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.OCFC,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.OCIEC
        };
        this.count = (reschedule = true, external = false) => {
          const { divider, lastCycle, cpu: cpu2 } = this;
          const { cycles } = cpu2;
          const delta = cycles - lastCycle;
          if (divider && delta >= divider || external) {
            const counterDelta = external ? 1 : Math.floor(delta / divider);
            this.lastCycle += counterDelta * divider;
            const val = this.tcnt;
            const { timerMode, TOP } = this;
            const phasePwm = timerMode === PWMPhaseCorrect || timerMode === PWMPhaseFrequencyCorrect;
            const newVal = phasePwm ? this.phasePwmCount(val, counterDelta) : (val + counterDelta) % (TOP + 1);
            const overflow = val + counterDelta > TOP;
            if (!this.tcntUpdated) {
              this.tcnt = newVal;
              if (!phasePwm) {
                this.timerUpdated(newVal, val);
              }
            }
            if (!phasePwm) {
              if (timerMode === FastPWM && overflow) {
                const { compA, compB } = this;
                if (compA) {
                  this.updateCompPin(compA, "A", true);
                }
                if (compB) {
                  this.updateCompPin(compB, "B", true);
                }
              }
              if (this.ocrUpdateMode == OCRUpdateMode.Bottom && overflow) {
                this.ocrA = this.nextOcrA;
                this.ocrB = this.nextOcrB;
                this.ocrC = this.nextOcrC;
              }
              if (overflow && (this.tovUpdateMode == TOVUpdateMode.Top || TOP === this.MAX)) {
                cpu2.setInterruptFlag(this.OVF);
              }
            }
          }
          if (this.tcntUpdated) {
            this.tcnt = this.tcntNext;
            this.tcntUpdated = false;
            if (this.tcnt === 0 && this.ocrUpdateMode === OCRUpdateMode.Bottom || this.tcnt === this.TOP && this.ocrUpdateMode === OCRUpdateMode.Top) {
              this.ocrA = this.nextOcrA;
              this.ocrB = this.nextOcrB;
              this.ocrC = this.nextOcrC;
            }
          }
          if (this.updateDivider) {
            const { CS } = this;
            const { externalClockPin } = this.config;
            const newDivider = this.config.dividers[CS];
            this.lastCycle = newDivider ? this.cpu.cycles : 0;
            this.updateDivider = false;
            this.divider = newDivider;
            if (this.config.externalClockPort && !this.externalClockPort) {
              this.externalClockPort = this.cpu.gpioByPort[this.config.externalClockPort];
            }
            if (this.externalClockPort) {
              this.externalClockPort.externalClockListeners[externalClockPin] = null;
            }
            if (newDivider) {
              cpu2.addClockEvent(this.count, this.lastCycle + newDivider - cpu2.cycles);
            } else if (this.externalClockPort && (CS === ExternalClockMode.FallingEdge || CS === ExternalClockMode.RisingEdge)) {
              this.externalClockPort.externalClockListeners[externalClockPin] = this.externalClockCallback;
              this.externalClockRisingEdge = CS === ExternalClockMode.RisingEdge;
            }
            return;
          }
          if (reschedule && divider) {
            cpu2.addClockEvent(this.count, this.lastCycle + divider - cpu2.cycles);
          }
        };
        this.externalClockCallback = (value) => {
          if (value === this.externalClockRisingEdge) {
            this.count(false, true);
          }
        };
        this.updateWGMConfig();
        this.cpu.readHooks[config.TCNT] = (addr) => {
          this.count(false);
          if (this.config.bits === 16) {
            this.cpu.data[addr + 1] = this.tcnt >> 8;
          }
          return this.cpu.data[addr] = this.tcnt & 255;
        };
        this.cpu.writeHooks[config.TCNT] = (value) => {
          this.tcntNext = this.highByteTemp << 8 | value;
          this.countingUp = true;
          this.tcntUpdated = true;
          this.cpu.updateClockEvent(this.count, 0);
          if (this.divider) {
            this.timerUpdated(this.tcntNext, this.tcntNext);
          }
        };
        this.cpu.writeHooks[config.OCRA] = (value) => {
          this.nextOcrA = this.highByteTemp << 8 | value;
          if (this.ocrUpdateMode === OCRUpdateMode.Immediate) {
            this.ocrA = this.nextOcrA;
          }
        };
        this.cpu.writeHooks[config.OCRB] = (value) => {
          this.nextOcrB = this.highByteTemp << 8 | value;
          if (this.ocrUpdateMode === OCRUpdateMode.Immediate) {
            this.ocrB = this.nextOcrB;
          }
        };
        if (this.hasOCRC) {
          this.cpu.writeHooks[config.OCRC] = (value) => {
            this.nextOcrC = this.highByteTemp << 8 | value;
            if (this.ocrUpdateMode === OCRUpdateMode.Immediate) {
              this.ocrC = this.nextOcrC;
            }
          };
        }
        if (this.config.bits === 16) {
          this.cpu.writeHooks[config.ICR] = (value) => {
            this.icr = this.highByteTemp << 8 | value;
          };
          const updateTempRegister = (value) => {
            this.highByteTemp = value;
          };
          const updateOCRHighRegister = (value, old, addr) => {
            this.highByteTemp = value & this.ocrMask >> 8;
            cpu.data[addr] = this.highByteTemp;
            return true;
          };
          this.cpu.writeHooks[config.TCNT + 1] = updateTempRegister;
          this.cpu.writeHooks[config.OCRA + 1] = updateOCRHighRegister;
          this.cpu.writeHooks[config.OCRB + 1] = updateOCRHighRegister;
          if (this.hasOCRC) {
            this.cpu.writeHooks[config.OCRC + 1] = updateOCRHighRegister;
          }
          this.cpu.writeHooks[config.ICR + 1] = updateTempRegister;
        }
        cpu.writeHooks[config.TCCRA] = (value) => {
          this.cpu.data[config.TCCRA] = value;
          this.updateWGMConfig();
          return true;
        };
        cpu.writeHooks[config.TCCRB] = (value) => {
          if (!config.TCCRC) {
            this.checkForceCompare(value);
            value &= ~(FOCA | FOCB);
          }
          this.cpu.data[config.TCCRB] = value;
          this.updateDivider = true;
          this.cpu.clearClockEvent(this.count);
          this.cpu.addClockEvent(this.count, 0);
          this.updateWGMConfig();
          return true;
        };
        if (config.TCCRC) {
          cpu.writeHooks[config.TCCRC] = (value) => {
            this.checkForceCompare(value);
          };
        }
        cpu.writeHooks[config.TIFR] = (value) => {
          this.cpu.data[config.TIFR] = value;
          this.cpu.clearInterruptByFlag(this.OVF, value);
          this.cpu.clearInterruptByFlag(this.OCFA, value);
          this.cpu.clearInterruptByFlag(this.OCFB, value);
          return true;
        };
        cpu.writeHooks[config.TIMSK] = (value) => {
          this.cpu.updateInterruptEnable(this.OVF, value);
          this.cpu.updateInterruptEnable(this.OCFA, value);
          this.cpu.updateInterruptEnable(this.OCFB, value);
        };
      }
      reset() {
        this.divider = 0;
        this.lastCycle = 0;
        this.ocrA = 0;
        this.nextOcrA = 0;
        this.ocrB = 0;
        this.nextOcrB = 0;
        this.ocrC = 0;
        this.nextOcrC = 0;
        this.icr = 0;
        this.tcnt = 0;
        this.tcntNext = 0;
        this.tcntUpdated = false;
        this.countingUp = false;
        this.updateDivider = true;
      }
      get TCCRA() {
        return this.cpu.data[this.config.TCCRA];
      }
      get TCCRB() {
        return this.cpu.data[this.config.TCCRB];
      }
      get TIMSK() {
        return this.cpu.data[this.config.TIMSK];
      }
      get CS() {
        return this.TCCRB & 7;
      }
      get WGM() {
        const mask = this.config.bits === 16 ? 24 : 8;
        return (this.TCCRB & mask) >> 1 | this.TCCRA & 3;
      }
      get TOP() {
        switch (this.topValue) {
          case TopOCRA:
            return this.ocrA;
          case TopICR:
            return this.icr;
          default:
            return this.topValue;
        }
      }
      get ocrMask() {
        switch (this.topValue) {
          case TopOCRA:
          case TopICR:
            return 65535;
          default:
            return this.topValue;
        }
      }
      /** Expose the raw value of TCNT, for use by the unit tests */
      get debugTCNT() {
        return this.tcnt;
      }
      updateWGMConfig() {
        const { config, WGM } = this;
        const wgmModes = config.bits === 16 ? wgmModes16Bit : wgmModes8Bit;
        const TCCRA = this.cpu.data[config.TCCRA];
        const [timerMode, topValue, ocrUpdateMode, tovUpdateMode, flags] = wgmModes[WGM];
        this.timerMode = timerMode;
        this.topValue = topValue;
        this.ocrUpdateMode = ocrUpdateMode;
        this.tovUpdateMode = tovUpdateMode;
        const pwmMode = timerMode === FastPWM || timerMode === PWMPhaseCorrect || timerMode === PWMPhaseFrequencyCorrect;
        const prevCompA = this.compA;
        this.compA = TCCRA >> 6 & 3;
        if (this.compA === 1 && pwmMode && !(flags & OCToggle)) {
          this.compA = 0;
        }
        if (!!prevCompA !== !!this.compA) {
          this.updateCompA(this.compA ? gpio_1.PinOverrideMode.Enable : gpio_1.PinOverrideMode.None);
        }
        const prevCompB = this.compB;
        this.compB = TCCRA >> 4 & 3;
        if (this.compB === 1 && pwmMode) {
          this.compB = 0;
        }
        if (!!prevCompB !== !!this.compB) {
          this.updateCompB(this.compB ? gpio_1.PinOverrideMode.Enable : gpio_1.PinOverrideMode.None);
        }
        if (this.hasOCRC) {
          const prevCompC = this.compC;
          this.compC = TCCRA >> 2 & 3;
          if (this.compC === 1 && pwmMode) {
            this.compC = 0;
          }
          if (!!prevCompC !== !!this.compC) {
            this.updateCompC(this.compC ? gpio_1.PinOverrideMode.Enable : gpio_1.PinOverrideMode.None);
          }
        }
      }
      phasePwmCount(value, delta) {
        const { ocrA, ocrB, ocrC, hasOCRC, TOP, MAX, tcntUpdated } = this;
        if (!value && !TOP) {
          delta = 0;
          if (this.ocrUpdateMode === OCRUpdateMode.Top) {
            this.ocrA = this.nextOcrA;
            this.ocrB = this.nextOcrB;
            this.ocrC = this.nextOcrC;
          }
        }
        while (delta > 0) {
          if (this.countingUp) {
            value++;
            if (value === TOP && !tcntUpdated) {
              this.countingUp = false;
              if (this.ocrUpdateMode === OCRUpdateMode.Top) {
                this.ocrA = this.nextOcrA;
                this.ocrB = this.nextOcrB;
                this.ocrC = this.nextOcrC;
              }
            }
          } else {
            value--;
            if (!value && !tcntUpdated) {
              this.countingUp = true;
              this.cpu.setInterruptFlag(this.OVF);
              if (this.ocrUpdateMode === OCRUpdateMode.Bottom) {
                this.ocrA = this.nextOcrA;
                this.ocrB = this.nextOcrB;
                this.ocrC = this.nextOcrC;
              }
            }
          }
          if (!tcntUpdated) {
            if (value === ocrA) {
              this.cpu.setInterruptFlag(this.OCFA);
              if (this.compA) {
                this.updateCompPin(this.compA, "A");
              }
            }
            if (value === ocrB) {
              this.cpu.setInterruptFlag(this.OCFB);
              if (this.compB) {
                this.updateCompPin(this.compB, "B");
              }
            }
            if (hasOCRC && value === ocrC) {
              this.cpu.setInterruptFlag(this.OCFC);
              if (this.compC) {
                this.updateCompPin(this.compC, "C");
              }
            }
          }
          delta--;
        }
        return value & MAX;
      }
      timerUpdated(value, prevValue) {
        const { ocrA, ocrB, ocrC, hasOCRC } = this;
        const overflow = prevValue > value;
        if ((prevValue < ocrA || overflow) && value >= ocrA || prevValue < ocrA && overflow) {
          this.cpu.setInterruptFlag(this.OCFA);
          if (this.compA) {
            this.updateCompPin(this.compA, "A");
          }
        }
        if ((prevValue < ocrB || overflow) && value >= ocrB || prevValue < ocrB && overflow) {
          this.cpu.setInterruptFlag(this.OCFB);
          if (this.compB) {
            this.updateCompPin(this.compB, "B");
          }
        }
        if (hasOCRC && ((prevValue < ocrC || overflow) && value >= ocrC || prevValue < ocrC && overflow)) {
          this.cpu.setInterruptFlag(this.OCFC);
          if (this.compC) {
            this.updateCompPin(this.compC, "C");
          }
        }
      }
      checkForceCompare(value) {
        if (this.timerMode == TimerMode.FastPWM || this.timerMode == TimerMode.PWMPhaseCorrect || this.timerMode == TimerMode.PWMPhaseFrequencyCorrect) {
          return;
        }
        if (value & FOCA) {
          this.updateCompPin(this.compA, "A");
        }
        if (value & FOCB) {
          this.updateCompPin(this.compB, "B");
        }
        if (this.config.compPortC && value & FOCC) {
          this.updateCompPin(this.compC, "C");
        }
      }
      updateCompPin(compValue, pinName, bottom = false) {
        let newValue = gpio_1.PinOverrideMode.None;
        const invertingMode = compValue === 3;
        const isSet = this.countingUp === invertingMode;
        switch (this.timerMode) {
          case Normal:
          case CTC:
            newValue = compToOverride(compValue);
            break;
          case FastPWM:
            if (compValue === 1) {
              newValue = bottom ? gpio_1.PinOverrideMode.None : gpio_1.PinOverrideMode.Toggle;
            } else {
              newValue = invertingMode !== bottom ? gpio_1.PinOverrideMode.Set : gpio_1.PinOverrideMode.Clear;
            }
            break;
          case PWMPhaseCorrect:
          case PWMPhaseFrequencyCorrect:
            if (compValue === 1) {
              newValue = gpio_1.PinOverrideMode.Toggle;
            } else {
              newValue = isSet ? gpio_1.PinOverrideMode.Set : gpio_1.PinOverrideMode.Clear;
            }
            break;
        }
        if (newValue !== gpio_1.PinOverrideMode.None) {
          if (pinName === "A") {
            this.updateCompA(newValue);
          } else if (pinName === "B") {
            this.updateCompB(newValue);
          } else {
            this.updateCompC(newValue);
          }
        }
      }
      updateCompA(value) {
        const { compPortA, compPinA } = this.config;
        const port = this.cpu.gpioByPort[compPortA];
        port === null || port === void 0 ? void 0 : port.timerOverridePin(compPinA, value);
      }
      updateCompB(value) {
        const { compPortB, compPinB } = this.config;
        const port = this.cpu.gpioByPort[compPortB];
        port === null || port === void 0 ? void 0 : port.timerOverridePin(compPinB, value);
      }
      updateCompC(value) {
        const { compPortC, compPinC } = this.config;
        const port = this.cpu.gpioByPort[compPortC];
        port === null || port === void 0 ? void 0 : port.timerOverridePin(compPinC, value);
      }
    };
    exports.AVRTimer = AVRTimer2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/timer-attiny.js
var require_timer_attiny = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/timer-attiny.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ATtinyTimer1 = exports.attinyTimer1Config = void 0;
    var gpio_1 = require_gpio();
    var CTC1 = 1 << 7;
    var PWM1A = 1 << 6;
    var CS_MASK = 15;
    var PWM1B_BIT = 1 << 6;
    var FOC1B = 1 << 3;
    var FOC1A = 1 << 2;
    var PSR1 = 1 << 1;
    exports.attinyTimer1Config = {
      TCCR1: 80,
      GTCCR: 76,
      TCNT1: 79,
      OCR1A: 78,
      OCR1B: 75,
      OCR1C: 77,
      TIFR: 88,
      TIMSK: 89,
      ovfInterrupt: 4,
      compAInterrupt: 3,
      compBInterrupt: 9,
      TOV1: 1 << 2,
      OCF1A: 1 << 6,
      OCF1B: 1 << 5,
      TOIE1: 1 << 2,
      OCIE1A: 1 << 6,
      OCIE1B: 1 << 5,
      compPortB: 56,
      compPinA: 1,
      // PB1
      compPinB: 4,
      // PB4
      dividers: {
        0: 0,
        1: 1,
        2: 2,
        3: 4,
        4: 8,
        5: 16,
        6: 32,
        7: 64,
        8: 128,
        9: 256,
        10: 512,
        11: 1024,
        12: 2048,
        13: 4096,
        14: 8192,
        15: 16384
      }
    };
    var ATtinyTimer1 = class {
      constructor(cpu, config) {
        this.cpu = cpu;
        this.config = config;
        this.lastCycle = 0;
        this.tcnt = 0;
        this.tcntNext = 0;
        this.tcntUpdated = false;
        this.ocrA = 0;
        this.ocrB = 0;
        this.ocrC = 0;
        this.divider = 0;
        this.updateDivider = false;
        this.countingUp = true;
        this.OVF = {
          address: this.config.ovfInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.TOV1,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.TOIE1
        };
        this.OCFA = {
          address: this.config.compAInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.OCF1A,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.OCIE1A
        };
        this.OCFB = {
          address: this.config.compBInterrupt,
          flagRegister: this.config.TIFR,
          flagMask: this.config.OCF1B,
          enableRegister: this.config.TIMSK,
          enableMask: this.config.OCIE1B
        };
        this.count = (reschedule = true) => {
          var _a;
          const { divider, lastCycle, cpu: cpu2 } = this;
          const { cycles } = cpu2;
          const delta = cycles - lastCycle;
          if (divider && delta >= divider) {
            const counterDelta = Math.floor(delta / divider);
            this.lastCycle += counterDelta * divider;
            const val = this.tcnt;
            const top = this.TOP;
            const phasePwm = (this.pwmA || this.pwmB) && !this.ctcMode;
            const newVal = phasePwm ? this.phasePwmCount(val, counterDelta) : (val + counterDelta) % (top + 1);
            const overflow = val + counterDelta > top;
            if (!this.tcntUpdated) {
              this.tcnt = newVal;
              if (!phasePwm) {
                this.timerUpdated(newVal, val);
              }
            }
            if (!phasePwm && overflow) {
              cpu2.setInterruptFlag(this.OVF);
            }
          }
          if (this.tcntUpdated) {
            this.tcnt = this.tcntNext;
            this.tcntUpdated = false;
          }
          if (this.updateDivider) {
            const cs = this.CS;
            const newDivider = (_a = this.config.dividers[cs]) !== null && _a !== void 0 ? _a : 0;
            this.lastCycle = newDivider ? this.cpu.cycles : 0;
            this.updateDivider = false;
            this.divider = newDivider;
            if (newDivider) {
              cpu2.addClockEvent(this.count, this.lastCycle + newDivider - cpu2.cycles);
            }
            return;
          }
          if (reschedule && divider) {
            cpu2.addClockEvent(this.count, this.lastCycle + divider - cpu2.cycles);
          }
        };
        const { TCCR1, GTCCR, TCNT1, OCR1A, OCR1B, OCR1C, TIFR, TIMSK } = config;
        cpu.readHooks[TCNT1] = () => {
          this.count(false);
          return cpu.data[TCNT1] = this.tcnt & 255;
        };
        cpu.writeHooks[TCNT1] = (value) => {
          this.tcntNext = value;
          this.countingUp = true;
          this.tcntUpdated = true;
          cpu.updateClockEvent(this.count, 0);
          if (this.divider) {
            this.timerUpdated(this.tcntNext, this.tcntNext);
          }
        };
        cpu.writeHooks[OCR1A] = (value) => {
          this.ocrA = value;
        };
        cpu.writeHooks[OCR1B] = (value) => {
          this.ocrB = value;
        };
        cpu.writeHooks[OCR1C] = (value) => {
          this.ocrC = value;
        };
        cpu.writeHooks[TCCR1] = (value) => {
          cpu.data[TCCR1] = value;
          this.updateDivider = true;
          cpu.clearClockEvent(this.count);
          cpu.addClockEvent(this.count, 0);
          this.updateCompConfig();
          return true;
        };
        const prevGtccrHook = cpu.writeHooks[GTCCR];
        cpu.writeHooks[GTCCR] = (value, oldValue, addr, mask) => {
          if (value & FOC1A) {
            this.forceCompare("A");
          }
          if (value & FOC1B) {
            this.forceCompare("B");
          }
          if (value & PSR1) {
            this.lastCycle = this.cpu.cycles;
          }
          value &= ~(FOC1A | FOC1B | PSR1);
          if (prevGtccrHook) {
            prevGtccrHook(value, oldValue, addr, mask);
          } else {
            cpu.data[GTCCR] = value;
          }
          this.updateCompConfig();
          return true;
        };
        const prevTifrHook = cpu.writeHooks[TIFR];
        cpu.writeHooks[TIFR] = (value, oldValue, addr, mask) => {
          if (prevTifrHook) {
            prevTifrHook(value, oldValue, addr, mask);
          } else {
            cpu.data[TIFR] = value;
          }
          cpu.clearInterruptByFlag(this.OVF, value);
          cpu.clearInterruptByFlag(this.OCFA, value);
          cpu.clearInterruptByFlag(this.OCFB, value);
          return true;
        };
        const prevTimskHook = cpu.writeHooks[TIMSK];
        cpu.writeHooks[TIMSK] = (value, oldValue, addr, mask) => {
          if (prevTimskHook) {
            prevTimskHook(value, oldValue, addr, mask);
          }
          cpu.updateInterruptEnable(this.OVF, value);
          cpu.updateInterruptEnable(this.OCFA, value);
          cpu.updateInterruptEnable(this.OCFB, value);
        };
      }
      get tccr1() {
        return this.cpu.data[this.config.TCCR1];
      }
      get gtccr() {
        return this.cpu.data[this.config.GTCCR];
      }
      get CS() {
        return this.tccr1 & CS_MASK;
      }
      get ctcMode() {
        return !!(this.tccr1 & CTC1);
      }
      get pwmA() {
        return !!(this.tccr1 & PWM1A);
      }
      get pwmB() {
        return !!(this.gtccr & PWM1B_BIT);
      }
      get comA() {
        return this.tccr1 >> 4 & 3;
      }
      get comB() {
        return this.gtccr >> 4 & 3;
      }
      /** TOP = OCR1C in CTC/PWM modes, 0xFF in Normal mode */
      get TOP() {
        if (this.ctcMode || this.pwmA || this.pwmB) {
          return this.ocrC;
        }
        return 255;
      }
      phasePwmCount(value, delta) {
        const top = this.TOP;
        while (delta > 0) {
          if (this.countingUp) {
            value++;
            if (value >= top) {
              value = top;
              this.countingUp = false;
            }
          } else {
            value--;
            if (value <= 0) {
              value = 0;
              this.countingUp = true;
              this.cpu.setInterruptFlag(this.OVF);
            }
          }
          if (!this.tcntUpdated) {
            if (value === this.ocrA) {
              this.cpu.setInterruptFlag(this.OCFA);
              this.updateCompPinPwm("A");
            }
            if (value === this.ocrB) {
              this.cpu.setInterruptFlag(this.OCFB);
              this.updateCompPinPwm("B");
            }
          }
          delta--;
        }
        return value & 255;
      }
      timerUpdated(value, prevValue) {
        const { ocrA, ocrB } = this;
        const overflow = prevValue > value;
        if ((prevValue < ocrA || overflow) && value >= ocrA || prevValue < ocrA && overflow) {
          this.cpu.setInterruptFlag(this.OCFA);
          if (this.comA && !this.pwmA) {
            this.updateCompPinNonPwm("A");
          }
        }
        if ((prevValue < ocrB || overflow) && value >= ocrB || prevValue < ocrB && overflow) {
          this.cpu.setInterruptFlag(this.OCFB);
          if (this.comB && !this.pwmB) {
            this.updateCompPinNonPwm("B");
          }
        }
      }
      forceCompare(channel) {
        if (channel === "A" && !this.pwmA && this.comA) {
          this.updateCompPinNonPwm("A");
        } else if (channel === "B" && !this.pwmB && this.comB) {
          this.updateCompPinNonPwm("B");
        }
      }
      updateCompPinNonPwm(channel) {
        var _a;
        const com = channel === "A" ? this.comA : this.comB;
        const pin = channel === "A" ? this.config.compPinA : this.config.compPinB;
        let mode;
        switch (com) {
          case 1:
            mode = gpio_1.PinOverrideMode.Toggle;
            break;
          case 2:
            mode = gpio_1.PinOverrideMode.Clear;
            break;
          case 3:
            mode = gpio_1.PinOverrideMode.Set;
            break;
          default:
            return;
        }
        (_a = this.cpu.gpioByPort[this.config.compPortB]) === null || _a === void 0 ? void 0 : _a.timerOverridePin(pin, mode);
      }
      updateCompPinPwm(channel) {
        var _a;
        const com = channel === "A" ? this.comA : this.comB;
        const pin = channel === "A" ? this.config.compPinA : this.config.compPinB;
        const invertingMode = com === 3;
        const isSet = this.countingUp === invertingMode;
        let mode;
        switch (com) {
          case 1:
            mode = gpio_1.PinOverrideMode.Toggle;
            break;
          case 2:
          case 3:
            mode = isSet ? gpio_1.PinOverrideMode.Set : gpio_1.PinOverrideMode.Clear;
            break;
          default:
            return;
        }
        (_a = this.cpu.gpioByPort[this.config.compPortB]) === null || _a === void 0 ? void 0 : _a.timerOverridePin(pin, mode);
      }
      updateCompConfig() {
        const port = this.cpu.gpioByPort[this.config.compPortB];
        if (!port)
          return;
        port.timerOverridePin(this.config.compPinA, this.comA ? gpio_1.PinOverrideMode.Enable : gpio_1.PinOverrideMode.None);
        port.timerOverridePin(this.config.compPinB, this.comB ? gpio_1.PinOverrideMode.Enable : gpio_1.PinOverrideMode.None);
      }
    };
    exports.ATtinyTimer1 = ATtinyTimer1;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/twi.js
var require_twi = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/twi.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRTWI = exports.NoopTWIEventHandler = exports.twiConfig = void 0;
    var TWCR_TWINT = 128;
    var TWCR_TWEA = 64;
    var TWCR_TWSTA = 32;
    var TWCR_TWSTO = 16;
    var TWCR_TWEN = 4;
    var TWCR_TWIE = 1;
    var TWSR_TWS_MASK = 248;
    var TWSR_TWPS1 = 2;
    var TWSR_TWPS0 = 1;
    var TWSR_TWPS_MASK = TWSR_TWPS1 | TWSR_TWPS0;
    var STATUS_TWI_IDLE = 248;
    var STATUS_START = 8;
    var STATUS_REPEATED_START = 16;
    var STATUS_SLAW_ACK = 24;
    var STATUS_SLAW_NACK = 32;
    var STATUS_DATA_SENT_ACK = 40;
    var STATUS_DATA_SENT_NACK = 48;
    var STATUS_SLAR_ACK = 64;
    var STATUS_SLAR_NACK = 72;
    var STATUS_DATA_RECEIVED_ACK = 80;
    var STATUS_DATA_RECEIVED_NACK = 88;
    exports.twiConfig = {
      twiInterrupt: 48,
      TWBR: 184,
      TWSR: 185,
      TWAR: 186,
      TWDR: 187,
      TWCR: 188,
      TWAMR: 189
    };
    var NoopTWIEventHandler = class {
      constructor(twi) {
        this.twi = twi;
      }
      start() {
        this.twi.completeStart();
      }
      stop() {
        this.twi.completeStop();
      }
      connectToSlave() {
        this.twi.completeConnect(false);
      }
      writeByte() {
        this.twi.completeWrite(false);
      }
      readByte() {
        this.twi.completeRead(255);
      }
    };
    exports.NoopTWIEventHandler = NoopTWIEventHandler;
    var AVRTWI2 = class {
      constructor(cpu, config, freqHz) {
        this.cpu = cpu;
        this.config = config;
        this.freqHz = freqHz;
        this.eventHandler = new NoopTWIEventHandler(this);
        this.busy = false;
        this.TWI = {
          address: this.config.twiInterrupt,
          flagRegister: this.config.TWCR,
          flagMask: TWCR_TWINT,
          enableRegister: this.config.TWCR,
          enableMask: TWCR_TWIE
        };
        this.updateStatus(STATUS_TWI_IDLE);
        this.cpu.writeHooks[config.TWCR] = (value) => {
          this.cpu.data[config.TWCR] = value;
          const clearInt = value & TWCR_TWINT;
          this.cpu.clearInterruptByFlag(this.TWI, value);
          this.cpu.updateInterruptEnable(this.TWI, value);
          const { status } = this;
          if (clearInt && value & TWCR_TWEN && !this.busy) {
            const twdrValue = this.cpu.data[this.config.TWDR];
            this.cpu.addClockEvent(() => {
              if (value & TWCR_TWSTA) {
                this.busy = true;
                this.eventHandler.start(status !== STATUS_TWI_IDLE);
              } else if (value & TWCR_TWSTO) {
                this.busy = true;
                this.eventHandler.stop();
              } else if (status === STATUS_START || status === STATUS_REPEATED_START) {
                this.busy = true;
                this.eventHandler.connectToSlave(twdrValue >> 1, twdrValue & 1 ? false : true);
              } else if (status === STATUS_SLAW_ACK || status === STATUS_DATA_SENT_ACK) {
                this.busy = true;
                this.eventHandler.writeByte(twdrValue);
              } else if (status === STATUS_SLAR_ACK || status === STATUS_DATA_RECEIVED_ACK) {
                this.busy = true;
                const ack = !!(value & TWCR_TWEA);
                this.eventHandler.readByte(ack);
              }
            }, 0);
            return true;
          }
        };
      }
      get prescaler() {
        switch (this.cpu.data[this.config.TWSR] & TWSR_TWPS_MASK) {
          case 0:
            return 1;
          case 1:
            return 4;
          case 2:
            return 16;
          case 3:
            return 64;
        }
        throw new Error("Invalid prescaler value!");
      }
      get sclFrequency() {
        return this.freqHz / (16 + 2 * this.cpu.data[this.config.TWBR] * this.prescaler);
      }
      completeStart() {
        this.busy = false;
        this.updateStatus(this.status === STATUS_TWI_IDLE ? STATUS_START : STATUS_REPEATED_START);
      }
      completeStop() {
        this.busy = false;
        this.cpu.data[this.config.TWCR] &= ~TWCR_TWSTO;
        this.updateStatus(STATUS_TWI_IDLE);
      }
      completeConnect(ack) {
        this.busy = false;
        if (this.cpu.data[this.config.TWDR] & 1) {
          this.updateStatus(ack ? STATUS_SLAR_ACK : STATUS_SLAR_NACK);
        } else {
          this.updateStatus(ack ? STATUS_SLAW_ACK : STATUS_SLAW_NACK);
        }
      }
      completeWrite(ack) {
        this.busy = false;
        this.updateStatus(ack ? STATUS_DATA_SENT_ACK : STATUS_DATA_SENT_NACK);
      }
      completeRead(value) {
        this.busy = false;
        const ack = !!(this.cpu.data[this.config.TWCR] & TWCR_TWEA);
        this.cpu.data[this.config.TWDR] = value;
        this.updateStatus(ack ? STATUS_DATA_RECEIVED_ACK : STATUS_DATA_RECEIVED_NACK);
      }
      get status() {
        return this.cpu.data[this.config.TWSR] & TWSR_TWS_MASK;
      }
      updateStatus(value) {
        const { TWSR } = this.config;
        this.cpu.data[TWSR] = this.cpu.data[TWSR] & ~TWSR_TWS_MASK | value;
        this.cpu.setInterruptFlag(this.TWI);
      }
    };
    exports.AVRTWI = AVRTWI2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/usart.js
var require_usart = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/usart.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRUSART = exports.usart0Config = void 0;
    exports.usart0Config = {
      rxCompleteInterrupt: 36,
      dataRegisterEmptyInterrupt: 38,
      txCompleteInterrupt: 40,
      UCSRA: 192,
      UCSRB: 193,
      UCSRC: 194,
      UBRRL: 196,
      UBRRH: 197,
      UDR: 198
    };
    var UCSRA_RXC = 128;
    var UCSRA_TXC = 64;
    var UCSRA_UDRE = 32;
    var UCSRA_U2X = 2;
    var UCSRA_MPCM = 1;
    var UCSRA_CFG_MASK = UCSRA_U2X;
    var UCSRB_RXCIE = 128;
    var UCSRB_TXCIE = 64;
    var UCSRB_UDRIE = 32;
    var UCSRB_RXEN = 16;
    var UCSRB_TXEN = 8;
    var UCSRB_UCSZ2 = 4;
    var UCSRB_CFG_MASK = UCSRB_UCSZ2 | UCSRB_RXEN | UCSRB_TXEN;
    var UCSRC_UPM1 = 32;
    var UCSRC_UPM0 = 16;
    var UCSRC_USBS = 8;
    var UCSRC_UCSZ1 = 4;
    var UCSRC_UCSZ0 = 2;
    var rxMasks = {
      5: 31,
      6: 63,
      7: 127,
      8: 255,
      9: 255
    };
    var AVRUSART2 = class {
      constructor(cpu, config, freqHz) {
        this.cpu = cpu;
        this.config = config;
        this.freqHz = freqHz;
        this.onByteTransmit = null;
        this.onLineTransmit = null;
        this.onRxComplete = null;
        this.onConfigurationChange = null;
        this.rxBusyValue = false;
        this.rxByte = 0;
        this.lineBuffer = "";
        this.RXC = {
          address: this.config.rxCompleteInterrupt,
          flagRegister: this.config.UCSRA,
          flagMask: UCSRA_RXC,
          enableRegister: this.config.UCSRB,
          enableMask: UCSRB_RXCIE,
          constant: true
        };
        this.UDRE = {
          address: this.config.dataRegisterEmptyInterrupt,
          flagRegister: this.config.UCSRA,
          flagMask: UCSRA_UDRE,
          enableRegister: this.config.UCSRB,
          enableMask: UCSRB_UDRIE
        };
        this.TXC = {
          address: this.config.txCompleteInterrupt,
          flagRegister: this.config.UCSRA,
          flagMask: UCSRA_TXC,
          enableRegister: this.config.UCSRB,
          enableMask: UCSRB_TXCIE
        };
        this.reset();
        this.cpu.writeHooks[config.UCSRA] = (value, oldValue) => {
          var _a;
          cpu.data[config.UCSRA] = value & (UCSRA_MPCM | UCSRA_U2X);
          cpu.clearInterruptByFlag(this.TXC, value);
          if ((value & UCSRA_CFG_MASK) !== (oldValue & UCSRA_CFG_MASK)) {
            (_a = this.onConfigurationChange) === null || _a === void 0 ? void 0 : _a.call(this);
          }
          return true;
        };
        this.cpu.writeHooks[config.UCSRB] = (value, oldValue) => {
          var _a;
          cpu.updateInterruptEnable(this.RXC, value);
          cpu.updateInterruptEnable(this.UDRE, value);
          cpu.updateInterruptEnable(this.TXC, value);
          if (value & UCSRB_RXEN && oldValue & UCSRB_RXEN) {
            cpu.clearInterrupt(this.RXC);
          }
          if (value & UCSRB_TXEN && !(oldValue & UCSRB_TXEN)) {
            cpu.setInterruptFlag(this.UDRE);
          }
          cpu.data[config.UCSRB] = value;
          if ((value & UCSRB_CFG_MASK) !== (oldValue & UCSRB_CFG_MASK)) {
            (_a = this.onConfigurationChange) === null || _a === void 0 ? void 0 : _a.call(this);
          }
          return true;
        };
        this.cpu.writeHooks[config.UCSRC] = (value) => {
          var _a;
          cpu.data[config.UCSRC] = value;
          (_a = this.onConfigurationChange) === null || _a === void 0 ? void 0 : _a.call(this);
          return true;
        };
        this.cpu.readHooks[config.UDR] = () => {
          var _a;
          const mask = (_a = rxMasks[this.bitsPerChar]) !== null && _a !== void 0 ? _a : 255;
          const result = this.rxByte & mask;
          this.rxByte = 0;
          this.cpu.clearInterrupt(this.RXC);
          return result;
        };
        this.cpu.writeHooks[config.UDR] = (value) => {
          if (this.onByteTransmit) {
            this.onByteTransmit(value);
          }
          if (this.onLineTransmit) {
            const ch = String.fromCharCode(value);
            if (ch === "\n") {
              this.onLineTransmit(this.lineBuffer);
              this.lineBuffer = "";
            } else {
              this.lineBuffer += ch;
            }
          }
          this.cpu.addClockEvent(() => {
            cpu.setInterruptFlag(this.UDRE);
            cpu.setInterruptFlag(this.TXC);
          }, this.cyclesPerChar);
          this.cpu.clearInterrupt(this.TXC);
          this.cpu.clearInterrupt(this.UDRE);
        };
        this.cpu.writeHooks[config.UBRRH] = (value) => {
          var _a;
          this.cpu.data[config.UBRRH] = value;
          (_a = this.onConfigurationChange) === null || _a === void 0 ? void 0 : _a.call(this);
          return true;
        };
        this.cpu.writeHooks[config.UBRRL] = (value) => {
          var _a;
          this.cpu.data[config.UBRRL] = value;
          (_a = this.onConfigurationChange) === null || _a === void 0 ? void 0 : _a.call(this);
          return true;
        };
      }
      reset() {
        this.cpu.data[this.config.UCSRA] = UCSRA_UDRE;
        this.cpu.data[this.config.UCSRB] = 0;
        this.cpu.data[this.config.UCSRC] = UCSRC_UCSZ1 | UCSRC_UCSZ0;
        this.rxBusyValue = false;
        this.rxByte = 0;
        this.lineBuffer = "";
      }
      get rxBusy() {
        return this.rxBusyValue;
      }
      writeByte(value, immediate = false) {
        var _a;
        const { cpu } = this;
        if (this.rxBusyValue || !this.rxEnable) {
          return false;
        }
        if (immediate) {
          this.rxByte = value;
          cpu.setInterruptFlag(this.RXC);
          (_a = this.onRxComplete) === null || _a === void 0 ? void 0 : _a.call(this);
        } else {
          this.rxBusyValue = true;
          cpu.addClockEvent(() => {
            this.rxBusyValue = false;
            this.writeByte(value, true);
          }, this.cyclesPerChar);
          return true;
        }
      }
      get cyclesPerChar() {
        const symbolsPerChar = 1 + this.bitsPerChar + this.stopBits + (this.parityEnabled ? 1 : 0);
        return (this.UBRR + 1) * this.multiplier * symbolsPerChar;
      }
      get UBRR() {
        const { UBRRH, UBRRL } = this.config;
        return this.cpu.data[UBRRH] << 8 | this.cpu.data[UBRRL];
      }
      get multiplier() {
        return this.cpu.data[this.config.UCSRA] & UCSRA_U2X ? 8 : 16;
      }
      get rxEnable() {
        return !!(this.cpu.data[this.config.UCSRB] & UCSRB_RXEN);
      }
      get txEnable() {
        return !!(this.cpu.data[this.config.UCSRB] & UCSRB_TXEN);
      }
      get baudRate() {
        return Math.floor(this.freqHz / (this.multiplier * (1 + this.UBRR)));
      }
      get bitsPerChar() {
        const ucsz = (this.cpu.data[this.config.UCSRC] & (UCSRC_UCSZ1 | UCSRC_UCSZ0)) >> 1 | this.cpu.data[this.config.UCSRB] & UCSRB_UCSZ2;
        switch (ucsz) {
          case 0:
            return 5;
          case 1:
            return 6;
          case 2:
            return 7;
          case 3:
            return 8;
          default:
          // 4..6 are reserved
          case 7:
            return 9;
        }
      }
      get stopBits() {
        return this.cpu.data[this.config.UCSRC] & UCSRC_USBS ? 2 : 1;
      }
      get parityEnabled() {
        return this.cpu.data[this.config.UCSRC] & UCSRC_UPM1 ? true : false;
      }
      get parityOdd() {
        return this.cpu.data[this.config.UCSRC] & UCSRC_UPM0 ? true : false;
      }
    };
    exports.AVRUSART = AVRUSART2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/usi.js
var require_usi = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/usi.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRUSI = void 0;
    var USICR = 45;
    var USISR = 46;
    var USIDR = 47;
    var USIBR = 48;
    var USICNT_MASK = 15;
    var USIDC = 1 << 4;
    var USIPF = 1 << 5;
    var USIOIF = 1 << 6;
    var USISIF = 1 << 7;
    var USITC = 1 << 0;
    var USICLK = 1 << 1;
    var USICS0 = 1 << 2;
    var USICS1 = 1 << 3;
    var USIWM0 = 1 << 4;
    var USIWM1 = 1 << 5;
    var USIOIE = 1 << 6;
    var USISIE = 1 << 7;
    var AVRUSI = class {
      constructor(cpu, port, portPin, dataPin, clockPin) {
        this.START = {
          address: 13,
          flagRegister: USISR,
          flagMask: USISIF,
          enableRegister: USICR,
          enableMask: USISIE
        };
        this.OVF = {
          address: 14,
          flagRegister: USISR,
          flagMask: USIOIF,
          enableRegister: USICR,
          enableMask: USIOIE
        };
        const PIN = portPin;
        const PORT = PIN + 2;
        port.addListener((value) => {
          const twoWire = (cpu.data[USICR] & USIWM1) === USIWM1;
          if (twoWire) {
            if (value & 1 << clockPin && !(value & 1 << dataPin)) {
              cpu.setInterruptFlag(this.START);
            }
            if (value & 1 << clockPin && value & 1 << dataPin) {
              cpu.data[USISR] |= USIPF;
            }
          }
        });
        const updateOutput = () => {
          const oldValue = cpu.data[PORT];
          const newValue = cpu.data[USIDR] & 128 ? oldValue | 1 << dataPin : oldValue & ~(1 << dataPin);
          cpu.writeHooks[PORT](newValue, oldValue, PORT, 255);
          if (newValue & 128 && !(cpu.data[PIN] & 128)) {
            cpu.data[USISR] |= USIDC;
          } else {
            cpu.data[USISR] &= ~USIDC;
          }
        };
        const count = () => {
          const counter = cpu.data[USISR] + 1 & USICNT_MASK;
          cpu.data[USISR] = cpu.data[USISR] & ~USICNT_MASK | counter;
          if (!counter) {
            cpu.data[USIBR] = cpu.data[USIDR];
            cpu.setInterruptFlag(this.OVF);
          }
        };
        const shift = (inputValue) => {
          cpu.data[USIDR] = cpu.data[USIDR] << 1 | inputValue;
          updateOutput();
        };
        cpu.writeHooks[USIDR] = (value) => {
          cpu.data[USIDR] = value;
          updateOutput();
          return true;
        };
        cpu.writeHooks[USISR] = (value) => {
          const writeClearMask = USISIF | USIOIF | USIPF;
          cpu.data[USISR] = cpu.data[USISR] & writeClearMask & ~value | value & 15;
          cpu.clearInterruptByFlag(this.START, value);
          cpu.clearInterruptByFlag(this.OVF, value);
          return true;
        };
        cpu.writeHooks[USICR] = (value) => {
          cpu.data[USICR] = value & ~(USICLK | USITC);
          cpu.updateInterruptEnable(this.START, value);
          cpu.updateInterruptEnable(this.OVF, value);
          const clockSrc = value & (USICS1 | USICS0) >> 2;
          const mode = value & (USIWM1 | USIWM0) >> 4;
          const usiClk = value & USICLK;
          port.openCollector = mode >= 2 ? 1 << dataPin : 0;
          const inputValue = cpu.data[PIN] & 1 << dataPin ? 1 : 0;
          if (usiClk && !clockSrc) {
            shift(inputValue);
            count();
          }
          if (value & USITC) {
            cpu.writeHooks[PIN](1 << clockPin, cpu.data[PIN], PIN, 255);
            const newValue = cpu.data[PIN] & 1 << clockPin;
            if (usiClk && (clockSrc === 2 || clockSrc === 3)) {
              if (clockSrc === 2 && newValue) {
                shift(inputValue);
              }
              if (clockSrc === 3 && !newValue) {
                shift(inputValue);
              }
              count();
            }
            return true;
          }
        };
      }
    };
    exports.AVRUSI = AVRUSI;
  }
});

// ../web/node_modules/avr8js/dist/cjs/peripherals/watchdog.js
var require_watchdog = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/peripherals/watchdog.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AVRWatchdog = exports.watchdogConfig = void 0;
    var MCUSR_WDRF = 8;
    var WDTCSR_WDIF = 128;
    var WDTCSR_WDIE = 64;
    var WDTCSR_WDP3 = 32;
    var WDTCSR_WDCE = 16;
    var WDTCSR_WDE = 8;
    var WDTCSR_WDP2 = 4;
    var WDTCSR_WDP1 = 2;
    var WDTCSR_WDP0 = 1;
    var WDTCSR_WDP210 = WDTCSR_WDP2 | WDTCSR_WDP1 | WDTCSR_WDP0;
    var WDTCSR_PROTECT_MASK = WDTCSR_WDE | WDTCSR_WDP3 | WDTCSR_WDP210;
    exports.watchdogConfig = {
      watchdogInterrupt: 12,
      MCUSR: 84,
      WDTCSR: 96
    };
    var AVRWatchdog2 = class {
      constructor(cpu, config, clock) {
        this.cpu = cpu;
        this.config = config;
        this.clock = clock;
        this.clockFrequency = 128e3;
        this.changeEnabledCycles = 0;
        this.watchdogTimeout = 0;
        this.enabledValue = false;
        this.scheduled = false;
        this.Watchdog = {
          address: this.config.watchdogInterrupt,
          flagRegister: this.config.WDTCSR,
          flagMask: WDTCSR_WDIF,
          enableRegister: this.config.WDTCSR,
          enableMask: WDTCSR_WDIE
        };
        this.checkWatchdog = () => {
          if (this.enabled && this.cpu.cycles >= this.watchdogTimeout) {
            const wdtcsr = this.cpu.data[this.config.WDTCSR];
            if (wdtcsr & WDTCSR_WDIE) {
              this.cpu.setInterruptFlag(this.Watchdog);
            }
            if (wdtcsr & WDTCSR_WDE) {
              if (wdtcsr & WDTCSR_WDIE) {
                this.cpu.data[this.config.WDTCSR] &= ~WDTCSR_WDIE;
              } else {
                this.cpu.reset();
                this.scheduled = false;
                this.cpu.data[this.config.MCUSR] |= MCUSR_WDRF;
                return;
              }
            }
            this.resetWatchdog();
          }
          if (this.enabled) {
            this.scheduled = true;
            this.cpu.addClockEvent(this.checkWatchdog, this.watchdogTimeout - this.cpu.cycles);
          } else {
            this.scheduled = false;
          }
        };
        const { WDTCSR } = config;
        this.cpu.onWatchdogReset = () => {
          this.resetWatchdog();
        };
        cpu.writeHooks[WDTCSR] = (value, oldValue) => {
          if (value & WDTCSR_WDCE && value & WDTCSR_WDE) {
            this.changeEnabledCycles = this.cpu.cycles + 4;
            value = value & ~WDTCSR_PROTECT_MASK;
          } else {
            if (this.cpu.cycles >= this.changeEnabledCycles) {
              value = value & ~WDTCSR_PROTECT_MASK | oldValue & WDTCSR_PROTECT_MASK;
            }
            this.enabledValue = !!(value & WDTCSR_WDE || value & WDTCSR_WDIE);
            this.cpu.data[WDTCSR] = value;
          }
          if (this.enabled) {
            this.resetWatchdog();
          }
          if (this.enabled && !this.scheduled) {
            this.cpu.addClockEvent(this.checkWatchdog, this.watchdogTimeout - this.cpu.cycles);
          }
          this.cpu.clearInterruptByFlag(this.Watchdog, value);
          return true;
        };
      }
      resetWatchdog() {
        const cycles = Math.floor(this.clock.frequency / this.clockFrequency * this.prescaler);
        this.watchdogTimeout = this.cpu.cycles + cycles;
      }
      get enabled() {
        return this.enabledValue;
      }
      /**
       * The base clock frequency is 128KHz. Thus, a prescaler of 2048 gives 16ms timeout.
       */
      get prescaler() {
        const wdtcsr = this.cpu.data[this.config.WDTCSR];
        const value = (wdtcsr & WDTCSR_WDP3) >> 2 | wdtcsr & WDTCSR_WDP210;
        return 2048 << value;
      }
    };
    exports.AVRWatchdog = AVRWatchdog2;
  }
});

// ../web/node_modules/avr8js/dist/cjs/index.js
var require_cjs = __commonJS({
  "../web/node_modules/avr8js/dist/cjs/index.js"(exports) {
    "use strict";
    var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __exportStar = exports && exports.__exportStar || function(m, exports2) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports2, p)) __createBinding(exports2, m, p);
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.watchdogConfig = exports.AVRWatchdog = exports.AVRUSI = exports.usart0Config = exports.AVRUSART = exports.attinyTimer1Config = exports.ATtinyTimer1 = exports.timer2Config = exports.timer1Config = exports.timer0Config = exports.AVRTimer = exports.spiConfig = exports.AVRSPI = exports.portLConfig = exports.portKConfig = exports.portJConfig = exports.portHConfig = exports.portGConfig = exports.portFConfig = exports.portEConfig = exports.portDConfig = exports.portCConfig = exports.portBConfig = exports.portAConfig = exports.PinState = exports.PCINT2 = exports.PCINT1 = exports.PCINT0 = exports.INT1 = exports.INT0 = exports.AVRIOPort = exports.eepromConfig = exports.EEPROMMemoryBackend = exports.AVREEPROM = exports.clockConfig = exports.AVRClock = exports.atmega328Channels = exports.adcConfig = exports.AVRADC = exports.ADCReference = exports.ADCMuxInputType = exports.avrInterrupt = exports.avrInstruction = exports.CPU = void 0;
    var cpu_1 = require_cpu();
    Object.defineProperty(exports, "CPU", { enumerable: true, get: function() {
      return cpu_1.CPU;
    } });
    var instruction_1 = require_instruction();
    Object.defineProperty(exports, "avrInstruction", { enumerable: true, get: function() {
      return instruction_1.avrInstruction;
    } });
    var interrupt_1 = require_interrupt();
    Object.defineProperty(exports, "avrInterrupt", { enumerable: true, get: function() {
      return interrupt_1.avrInterrupt;
    } });
    var adc_1 = require_adc();
    Object.defineProperty(exports, "ADCMuxInputType", { enumerable: true, get: function() {
      return adc_1.ADCMuxInputType;
    } });
    Object.defineProperty(exports, "ADCReference", { enumerable: true, get: function() {
      return adc_1.ADCReference;
    } });
    Object.defineProperty(exports, "AVRADC", { enumerable: true, get: function() {
      return adc_1.AVRADC;
    } });
    Object.defineProperty(exports, "adcConfig", { enumerable: true, get: function() {
      return adc_1.adcConfig;
    } });
    Object.defineProperty(exports, "atmega328Channels", { enumerable: true, get: function() {
      return adc_1.atmega328Channels;
    } });
    var clock_1 = require_clock();
    Object.defineProperty(exports, "AVRClock", { enumerable: true, get: function() {
      return clock_1.AVRClock;
    } });
    Object.defineProperty(exports, "clockConfig", { enumerable: true, get: function() {
      return clock_1.clockConfig;
    } });
    var eeprom_1 = require_eeprom();
    Object.defineProperty(exports, "AVREEPROM", { enumerable: true, get: function() {
      return eeprom_1.AVREEPROM;
    } });
    Object.defineProperty(exports, "EEPROMMemoryBackend", { enumerable: true, get: function() {
      return eeprom_1.EEPROMMemoryBackend;
    } });
    Object.defineProperty(exports, "eepromConfig", { enumerable: true, get: function() {
      return eeprom_1.eepromConfig;
    } });
    var gpio_1 = require_gpio();
    Object.defineProperty(exports, "AVRIOPort", { enumerable: true, get: function() {
      return gpio_1.AVRIOPort;
    } });
    Object.defineProperty(exports, "INT0", { enumerable: true, get: function() {
      return gpio_1.INT0;
    } });
    Object.defineProperty(exports, "INT1", { enumerable: true, get: function() {
      return gpio_1.INT1;
    } });
    Object.defineProperty(exports, "PCINT0", { enumerable: true, get: function() {
      return gpio_1.PCINT0;
    } });
    Object.defineProperty(exports, "PCINT1", { enumerable: true, get: function() {
      return gpio_1.PCINT1;
    } });
    Object.defineProperty(exports, "PCINT2", { enumerable: true, get: function() {
      return gpio_1.PCINT2;
    } });
    Object.defineProperty(exports, "PinState", { enumerable: true, get: function() {
      return gpio_1.PinState;
    } });
    Object.defineProperty(exports, "portAConfig", { enumerable: true, get: function() {
      return gpio_1.portAConfig;
    } });
    Object.defineProperty(exports, "portBConfig", { enumerable: true, get: function() {
      return gpio_1.portBConfig;
    } });
    Object.defineProperty(exports, "portCConfig", { enumerable: true, get: function() {
      return gpio_1.portCConfig;
    } });
    Object.defineProperty(exports, "portDConfig", { enumerable: true, get: function() {
      return gpio_1.portDConfig;
    } });
    Object.defineProperty(exports, "portEConfig", { enumerable: true, get: function() {
      return gpio_1.portEConfig;
    } });
    Object.defineProperty(exports, "portFConfig", { enumerable: true, get: function() {
      return gpio_1.portFConfig;
    } });
    Object.defineProperty(exports, "portGConfig", { enumerable: true, get: function() {
      return gpio_1.portGConfig;
    } });
    Object.defineProperty(exports, "portHConfig", { enumerable: true, get: function() {
      return gpio_1.portHConfig;
    } });
    Object.defineProperty(exports, "portJConfig", { enumerable: true, get: function() {
      return gpio_1.portJConfig;
    } });
    Object.defineProperty(exports, "portKConfig", { enumerable: true, get: function() {
      return gpio_1.portKConfig;
    } });
    Object.defineProperty(exports, "portLConfig", { enumerable: true, get: function() {
      return gpio_1.portLConfig;
    } });
    var spi_1 = require_spi();
    Object.defineProperty(exports, "AVRSPI", { enumerable: true, get: function() {
      return spi_1.AVRSPI;
    } });
    Object.defineProperty(exports, "spiConfig", { enumerable: true, get: function() {
      return spi_1.spiConfig;
    } });
    var timer_1 = require_timer();
    Object.defineProperty(exports, "AVRTimer", { enumerable: true, get: function() {
      return timer_1.AVRTimer;
    } });
    Object.defineProperty(exports, "timer0Config", { enumerable: true, get: function() {
      return timer_1.timer0Config;
    } });
    Object.defineProperty(exports, "timer1Config", { enumerable: true, get: function() {
      return timer_1.timer1Config;
    } });
    Object.defineProperty(exports, "timer2Config", { enumerable: true, get: function() {
      return timer_1.timer2Config;
    } });
    var timer_attiny_1 = require_timer_attiny();
    Object.defineProperty(exports, "ATtinyTimer1", { enumerable: true, get: function() {
      return timer_attiny_1.ATtinyTimer1;
    } });
    Object.defineProperty(exports, "attinyTimer1Config", { enumerable: true, get: function() {
      return timer_attiny_1.attinyTimer1Config;
    } });
    __exportStar(require_twi(), exports);
    var usart_1 = require_usart();
    Object.defineProperty(exports, "AVRUSART", { enumerable: true, get: function() {
      return usart_1.AVRUSART;
    } });
    Object.defineProperty(exports, "usart0Config", { enumerable: true, get: function() {
      return usart_1.usart0Config;
    } });
    var usi_1 = require_usi();
    Object.defineProperty(exports, "AVRUSI", { enumerable: true, get: function() {
      return usi_1.AVRUSI;
    } });
    var watchdog_1 = require_watchdog();
    Object.defineProperty(exports, "AVRWatchdog", { enumerable: true, get: function() {
      return watchdog_1.AVRWatchdog;
    } });
    Object.defineProperty(exports, "watchdogConfig", { enumerable: true, get: function() {
      return watchdog_1.watchdogConfig;
    } });
  }
});

// src/sim/hostShim.js
import { parentPort, workerData } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
globalThis.self = globalThis;
globalThis.postMessage = (msg, transfer) => parentPort.postMessage(msg, transfer);
var errorHandlers = [];
globalThis.addEventListener = (type, fn) => {
  if (type === "error") errorHandlers.push(fn);
};
process.on("uncaughtException", (err) => {
  if (!errorHandlers.length) throw err;
  for (const fn of errorHandlers) fn({ message: err?.message || String(err), error: err });
});
var realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (typeof url === "string" && url.startsWith("/")) {
    const file = normalize(join(workerData.publicDir, url));
    if (!file.startsWith(normalize(workerData.publicDir))) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(file));
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  return realFetch(url, opts);
};
parentPort.on("message", (data) => {
  globalThis.onmessage?.({ data });
});

// ../web/src/SimulatorWorker.js
var import_avr8js = __toESM(require_cjs(), 1);

// ../web/src/sim/partDevices.js
function sensirionCrc(hi, lo) {
  let crc = 255;
  for (const b of [hi, lo]) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 128 ? (crc << 1 ^ 49) & 255 : crc << 1 & 255;
  }
  return crc;
}
function sht31Raw(tempC, humidity) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const t = Math.round((clamp(tempC, -45, 130) + 45) / 175 * 65535);
  const h = Math.round(clamp(humidity, 0, 100) / 100 * 65535);
  return { t, h };
}
function words(...vals) {
  const out = [];
  for (const v of vals) {
    const hi = v >> 8 & 255, lo = v & 255;
    out.push(hi, lo, sensirionCrc(hi, lo));
  }
  return out;
}
function makeSht31(cfg = {}) {
  let temp = cfg.temp ?? 24, humidity = cfg.humidity ?? 55;
  let cmd = [], out = [], idx = 0;
  function exec(c) {
    if (c === 62253) {
      out = words(0);
      idx = 0;
      return;
    }
    if (c === 12450 || c === 12353 || c === 12397 || c === 12390) {
      out = [];
      idx = 0;
      return;
    }
    const hi = c >> 8;
    if (hi === 36 || hi === 44 || hi >= 32 && hi <= 39 || c === 57344) {
      const r = sht31Raw(temp, humidity);
      out = words(r.t, r.h);
      idx = 0;
    }
  }
  return {
    addr: cfg.addr ?? 68,
    set(v) {
      if (v.temp != null) temp = v.temp;
      if (v.humidity != null) humidity = v.humidity;
    },
    connect(write) {
      if (write) cmd = [];
      else idx = 0;
      return true;
    },
    write(v) {
      cmd.push(v & 255);
      if (cmd.length === 2) {
        exec(cmd[0] << 8 | cmd[1]);
        cmd = [];
      }
      return true;
    },
    read() {
      return idx < out.length ? out[idx++] : 255;
    },
    stop() {
    }
  };
}
function makePcf8574(cfg = {}) {
  let latch = 255;
  let closed = (cfg.inputs ?? 0) & 255;
  return {
    addr: cfg.addr ?? 32,
    set(v) {
      if (v.inputs != null) closed = v.inputs & 255;
    },
    connect() {
      return true;
    },
    write(v) {
      latch = v & 255;
      return true;
    },
    read() {
      return latch & ~closed & 255;
    },
    stop() {
    },
    get latch() {
      return latch;
    }
  };
}
function makeHc165(cfg = {}) {
  let inputs = (cfg.inputs ?? 0) & 255;
  let reg = 0, lastClk = 0;
  const qh = () => reg >> 7 & 1;
  function load() {
    reg = inputs;
  }
  return {
    set(v) {
      if (v.inputs != null) inputs = v.inputs & 255;
    },
    step({ ld, clk, inh = 0, ser = 0 }) {
      if (ld === 0) {
        load();
        lastClk = clk;
        return qh();
      }
      if (clk === 1 && lastClk === 0 && inh === 0) reg = (reg << 1 | ser & 1) & 255;
      lastClk = clk;
      return qh();
    },
    get qh() {
      return qh();
    }
  };
}

// ../web/src/sim/neopixel.js
var NEO_BIT_SPLIT_NS = 600;
var NEO_RESET_NS = 5e4;
var MIN_HIGH_NS = 100;
var MAX_HIGH_NS = 5e3;
function makeNeoPixelDecoder({ count = 8, onFrame, latchOnGap = true } = {}) {
  const pixels = Array.from({ length: count }, () => [0, 0, 0]);
  let level = 0, riseT = null, lastFallT = null;
  let cur = 0, bits = 0, bytes = [];
  function show() {
    const n = Math.min(count, Math.floor(bytes.length / 3));
    for (let i = 0; i < n; i++) {
      const g = bytes[i * 3], r = bytes[i * 3 + 1], b = bytes[i * 3 + 2];
      pixels[i] = [r, g, b];
    }
    bytes = [];
    cur = 0;
    bits = 0;
    if (n > 0) onFrame?.(pixels.map((p) => p.slice()));
  }
  return {
    // high: the new level of the data pin; tNs: when it changed.
    edge(high, tNs) {
      const lv = high ? 1 : 0;
      if (lv === level) return;
      if (lv) {
        if (latchOnGap && lastFallT != null && tNs - lastFallT >= NEO_RESET_NS) show();
        riseT = tNs;
      } else {
        if (riseT != null) {
          const h = tNs - riseT;
          if (h >= MIN_HIGH_NS && h <= MAX_HIGH_NS) {
            cur = (cur << 1 | (h > NEO_BIT_SPLIT_NS ? 1 : 0)) & 255;
            if (++bits === 8) {
              if (bytes.length < count * 3) bytes.push(cur);
              cur = 0;
              bits = 0;
            }
          } else {
            cur = 0;
            bits = 0;
          }
        }
        lastFallT = tNs;
      }
      level = lv;
    },
    // Call now and then with the current time: a frame is shown once the
    // line has been low long enough to latch, even if no edge follows.
    poll(nowNs) {
      if (latchOnGap && !level && lastFallT != null && bytes.length && nowNs - lastFallT >= NEO_RESET_NS) show();
    },
    // Show what has arrived since the last frame, if the line is low and
    // at least one whole pixel came in. Returns whether a frame was shown.
    latch() {
      if (level || bytes.length < 3) return false;
      show();
      return true;
    },
    get level() {
      return level;
    },
    get pixels() {
      return pixels.map((p) => p.slice());
    }
  };
}

// ../web/src/sim/sdCard.js
var BLOCK = 512;
var CARD_BLOCKS = 65536;
var PART_START = 2048;
var SECTORS_PER_CLUSTER = 4;
var RESERVED = 1;
var FATS = 2;
var ROOT_ENTRIES = 512;
var ROOT_SECTORS = ROOT_ENTRIES * 32 / BLOCK;
var MAX_FILE_BYTES = 64 * 1024;
var MAX_CARD_BYTES = 256 * 1024;
var MAX_FILES = 64;
function makeBlockStore(blocks = CARD_BLOCKS) {
  const map = /* @__PURE__ */ new Map();
  return {
    blocks,
    read(i) {
      const b = map.get(i);
      return b ? b.slice() : new Uint8Array(BLOCK);
    },
    write(i, data) {
      if (i < 0 || i >= blocks) return false;
      const b = new Uint8Array(BLOCK);
      b.set(data.subarray(0, BLOCK));
      if (b.every((v) => v === 0)) map.delete(i);
      else map.set(i, b);
      return true;
    },
    erase(from, to) {
      for (const k of [...map.keys()]) if (k >= from && k <= to) map.delete(k);
    },
    get used() {
      return map.size;
    }
  };
}
var NAME_CHARS = /^[A-Z0-9!#$%&'()\-@^_`{}~]+$/;
function toShortName(name) {
  const m = /^([^.]{1,8})(?:\.([^.]{1,3}))?$/.exec(String(name ?? "").trim().toUpperCase());
  if (!m) return null;
  const base = m[1], ext = m[2] || "";
  if (!NAME_CHARS.test(base) || ext && !NAME_CHARS.test(ext)) return null;
  return base.padEnd(8, " ") + ext.padEnd(3, " ");
}
function normalizeName(name) {
  const s = toShortName(name);
  if (!s) return null;
  const base = s.slice(0, 8).trimEnd(), ext = s.slice(8).trimEnd();
  return ext ? `${base}.${ext}` : base;
}
function normalizePath(path) {
  const parts = String(path ?? "").trim().replace(/^\/+/, "").split("/");
  if (!parts.length || parts.length > 5) return null;
  const out = [];
  for (const p of parts) {
    const n = normalizeName(p);
    if (!n) return null;
    out.push(n);
  }
  return out.join("/");
}
function displayName(entry, off) {
  let base = "", ext = "";
  for (let i = 0; i < 8; i++) base += String.fromCharCode(entry[off + i]);
  for (let i = 8; i < 11; i++) ext += String.fromCharCode(entry[off + i]);
  if (base.charCodeAt(0) === 5) base = "\xE5" + base.slice(1);
  base = base.trimEnd();
  ext = ext.trimEnd();
  return ext ? `${base}.${ext}` : base;
}
function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s);
}
function b64ToBytes(b64) {
  const s = atob(String(b64 || ""));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function filesFromProps(list) {
  const out = [];
  let total = 0;
  for (const f of Array.isArray(list) ? list : []) {
    const name = normalizePath(f && f.name);
    if (!name || out.some((o) => o.name === name)) continue;
    let data;
    try {
      data = b64ToBytes(f.b64);
    } catch {
      continue;
    }
    if (data.length > MAX_FILE_BYTES || total + data.length > MAX_CARD_BYTES) continue;
    total += data.length;
    out.push({ name, data });
    if (out.length >= MAX_FILES) break;
  }
  return out;
}
var u16 = (b, o) => b[o] | b[o + 1] << 8;
var u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
function w16(b, o, v) {
  b[o] = v & 255;
  b[o + 1] = v >> 8 & 255;
}
function w32(b, o, v) {
  b[o] = v & 255;
  b[o + 1] = v >>> 8 & 255;
  b[o + 2] = v >>> 16 & 255;
  b[o + 3] = v >>> 24 & 255;
}
function ascii(b, o, s) {
  for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i);
}
var FAT_DATE = 2026 - 1980 << 9 | 1 << 5 | 1;
var FAT_TIME = 12 << 11;
function fatLayout(total = CARD_BLOCKS - PART_START) {
  let fatSize = 1;
  for (; ; ) {
    const clusters = Math.floor((total - RESERVED - ROOT_SECTORS - FATS * fatSize) / SECTORS_PER_CLUSTER);
    if ((clusters + 2) * 2 <= fatSize * BLOCK) {
      const fatStart = RESERVED;
      const rootStart = fatStart + FATS * fatSize;
      const dataStart = rootStart + ROOT_SECTORS;
      return { total, fatSize, clusters, fatStart, rootStart, dataStart, spc: SECTORS_PER_CLUSTER };
    }
    fatSize++;
  }
}
function dirEntry(buf, off, short, attr, cluster, size) {
  ascii(buf, off, short);
  buf[off + 11] = attr;
  w16(buf, off + 14, FAT_TIME);
  w16(buf, off + 16, FAT_DATE);
  w16(buf, off + 18, FAT_DATE);
  w16(buf, off + 22, FAT_TIME);
  w16(buf, off + 24, FAT_DATE);
  w16(buf, off + 26, cluster);
  w32(buf, off + 28, size);
}
function buildCard(files = []) {
  const store = makeBlockStore(CARD_BLOCKS);
  const L = fatLayout();
  const clusterBytes = L.spc * BLOCK;
  const mbr = new Uint8Array(BLOCK);
  const pe = 446;
  mbr[pe] = 0;
  mbr[pe + 1] = 254;
  mbr[pe + 2] = 255;
  mbr[pe + 3] = 255;
  mbr[pe + 4] = 6;
  mbr[pe + 5] = 254;
  mbr[pe + 6] = 255;
  mbr[pe + 7] = 255;
  w32(mbr, pe + 8, PART_START);
  w32(mbr, pe + 12, L.total);
  mbr[510] = 85;
  mbr[511] = 170;
  store.write(0, mbr);
  const bs = new Uint8Array(BLOCK);
  bs[0] = 235;
  bs[1] = 60;
  bs[2] = 144;
  ascii(bs, 3, "PULSMIRA");
  w16(bs, 11, BLOCK);
  bs[13] = L.spc;
  w16(bs, 14, RESERVED);
  bs[16] = FATS;
  w16(bs, 17, ROOT_ENTRIES);
  if (L.total < 65536) w16(bs, 19, L.total);
  else w32(bs, 32, L.total);
  bs[21] = 248;
  w16(bs, 22, L.fatSize);
  w16(bs, 24, 63);
  w16(bs, 26, 255);
  w32(bs, 28, PART_START);
  bs[36] = 128;
  bs[38] = 41;
  w32(bs, 39, 1296650817);
  ascii(bs, 43, "PULSEMIRA  ");
  ascii(bs, 54, "FAT16   ");
  bs[510] = 85;
  bs[511] = 170;
  store.write(PART_START, bs);
  const tree = { dir: true, children: /* @__PURE__ */ new Map() };
  for (const f of files) {
    const path = normalizePath(f && f.name);
    if (!path) continue;
    const parts = path.split("/");
    let node = tree, ok = true;
    for (const part of parts.slice(0, -1)) {
      let child = node.children.get(part);
      if (!child) {
        child = { dir: true, children: /* @__PURE__ */ new Map() };
        node.children.set(part, child);
      }
      if (!child.dir) {
        ok = false;
        break;
      }
      node = child;
    }
    const last = parts[parts.length - 1];
    if (!ok || node.children.has(last)) continue;
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data || []);
    node.children.set(last, { dir: false, data });
  }
  const fat = new Uint16Array(L.clusters + 2);
  fat[0] = 65528;
  fat[1] = 65535;
  let next = 2;
  const alloc = (n) => {
    if (n === 0) return 0;
    if (next + n > L.clusters + 2) return -1;
    const first = next;
    for (let c = 0; c < n; c++) fat[first + c] = c === n - 1 ? 65535 : first + c + 1;
    next += n;
    return first;
  };
  const writeClusters = (first, bytes) => {
    for (let off = 0, cl = first; off < bytes.length; off += clusterBytes, cl++) {
      for (let s = 0; s < L.spc; s++) {
        const o = off + s * BLOCK;
        if (o >= bytes.length) break;
        store.write(PART_START + L.dataStart + (cl - 2) * L.spc + s, bytes.subarray(o, o + BLOCK));
      }
    }
  };
  const fill = (node, buf, slot, self2) => {
    for (const [name, child] of node.children) {
      if ((slot + 1) * 32 > buf.length) break;
      const short = toShortName(name);
      if (child.dir) {
        const bytes = new Uint8Array(Math.ceil((child.children.size + 2) * 32 / clusterBytes) * clusterBytes);
        const first = alloc(bytes.length / clusterBytes);
        if (first < 0) continue;
        dirEntry(bytes, 0, ".          ", 16, first, 0);
        dirEntry(bytes, 32, "..         ", 16, self2, 0);
        fill(child, bytes, 2, first);
        writeClusters(first, bytes);
        dirEntry(buf, slot++ * 32, short, 16, first, 0);
      } else {
        const first = alloc(Math.ceil(child.data.length / clusterBytes));
        if (first < 0) continue;
        writeClusters(first, child.data);
        dirEntry(buf, slot++ * 32, short, 32, first, child.data.length);
      }
    }
  };
  const root = new Uint8Array(ROOT_SECTORS * BLOCK);
  ascii(root, 0, "PULSEMIRA  ");
  root[11] = 8;
  fill(tree, root, 1, 0);
  const fatBytes = new Uint8Array(fat.buffer);
  for (let copy = 0; copy < FATS; copy++) {
    for (let s = 0; s < L.fatSize; s++) {
      const chunk = fatBytes.subarray(s * BLOCK, (s + 1) * BLOCK);
      if (!chunk.length) break;
      store.write(PART_START + L.fatStart + copy * L.fatSize + s, chunk);
    }
  }
  for (let s = 0; s < ROOT_SECTORS; s++) store.write(PART_START + L.rootStart + s, root.subarray(s * BLOCK, (s + 1) * BLOCK));
  return store;
}
function readCard(store, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const mbr = store.read(0);
  let start = 0;
  if (mbr[510] === 85 && mbr[511] === 170 && u32(mbr, 446 + 8) && u32(mbr, 446 + 12)) start = u32(mbr, 446 + 8);
  const bs = store.read(start);
  if (u16(bs, 11) !== BLOCK) return [];
  const spc = bs[13], reserved = u16(bs, 14), fats = bs[16], rootEntries = u16(bs, 17);
  const total = u16(bs, 19) || u32(bs, 32), fatSize = u16(bs, 22);
  if (!spc || !fats || !fatSize || !rootEntries) return [];
  const rootSectors = Math.ceil(rootEntries * 32 / BLOCK);
  const fatStart = start + reserved;
  const rootStart = fatStart + fats * fatSize;
  const dataStart = rootStart + rootSectors;
  const clusters = Math.floor((total - (dataStart - start)) / spc);
  if (clusters < 4085 || clusters >= 65525) return [];
  const fatCache = /* @__PURE__ */ new Map();
  const fatEntry = (cl) => {
    const sector = fatStart + Math.floor(cl * 2 / BLOCK);
    let b = fatCache.get(sector);
    if (!b) {
      b = store.read(sector);
      fatCache.set(sector, b);
    }
    return u16(b, cl * 2 % BLOCK);
  };
  const chain = (first) => {
    const out = [], seen = /* @__PURE__ */ new Set();
    for (let cl = first; cl >= 2 && cl < clusters + 2 && !seen.has(cl); cl = fatEntry(cl)) {
      seen.add(cl);
      out.push(cl);
    }
    return out;
  };
  const clusterData = (cls) => {
    const buf = new Uint8Array(cls.length * spc * BLOCK);
    cls.forEach((cl, i) => {
      for (let s = 0; s < spc; s++) buf.set(store.read(dataStart + (cl - 2) * spc + s), (i * spc + s) * BLOCK);
    });
    return buf;
  };
  const files = [];
  let budget = maxBytes;
  const walk = (dir, prefix, depth) => {
    for (let off = 0; off + 32 <= dir.length; off += 32) {
      const first = dir[off];
      if (first === 0) return;
      if (first === 229) continue;
      const attr = dir[off + 11];
      if (attr === 15 || attr & 8) continue;
      const name = displayName(dir, off);
      if (name === "." || name === "..") continue;
      const cl = u16(dir, off + 26);
      if (attr & 16) {
        if (depth < 8 && cl >= 2) walk(clusterData(chain(cl)), prefix + name + "/", depth + 1);
        continue;
      }
      const size = u32(dir, off + 28);
      if (size > budget) continue;
      const data = size ? clusterData(chain(cl)).slice(0, size) : new Uint8Array(0);
      budget -= data.length;
      files.push({ name: prefix + name, data });
    }
  };
  const root = new Uint8Array(rootSectors * BLOCK);
  for (let s = 0; s < rootSectors; s++) root.set(store.read(rootStart + s), s * BLOCK);
  walk(root, "", 0);
  return files;
}
var CSD = (blocks) => {
  const c = blocks / 1024 - 1;
  return [64, 14, 0, 50, 91, 89, 0, c >> 16 & 63, c >> 8 & 255, c & 255, 127, 128, 10, 64, 0, 1];
};
var CID = [80, 77, 77, 73, 82, 65, 49, 32, 16, 18, 52, 86, 120, 1, 154, 1];
var SCR = [2, 53, 128, 0, 0, 0, 0, 0];
function makeSdCard(store = buildCard([]), { onWrite } = {}) {
  let selected = false;
  let cmd = [];
  let out = [];
  let idle = true, app = false, initTries = 0;
  let readNext = -1;
  let wr = null;
  let eraseFrom = 0, eraseTo = 0;
  const r1 = () => idle ? 1 : 0;
  const inRange = (b) => b >= 0 && b < store.blocks;
  function dataBlock(bytes) {
    return [255, 254, ...bytes, 255, 255];
  }
  function exec(c, arg) {
    if (app) {
      app = false;
      if (c === 41) {
        initTries++;
        if (initTries >= 2) idle = false;
        out = [r1()];
        return;
      }
      if (c === 23) {
        out = [r1()];
        return;
      }
      if (c === 13) {
        out = [r1(), 0, ...dataBlock(new Array(64).fill(0))];
        return;
      }
      if (c === 51) {
        out = [r1(), ...dataBlock(SCR)];
        return;
      }
      out = [r1() | 4];
      return;
    }
    switch (c) {
      case 0:
        idle = true;
        initTries = 0;
        readNext = -1;
        wr = null;
        out = [1];
        return;
      case 8:
        out = [r1(), 0, 0, arg >> 8 & 15, arg & 255];
        return;
      case 9:
        out = [r1(), ...dataBlock(CSD(store.blocks))];
        return;
      case 10:
        out = [r1(), ...dataBlock(CID)];
        return;
      case 12:
        readNext = -1;
        out = [255, r1(), 0, 0];
        return;
      case 13:
        out = [r1(), 0];
        return;
      case 16:
      case 59:
        out = [r1()];
        return;
      case 17:
        if (idle) {
          out = [5];
          return;
        }
        if (!inRange(arg)) {
          out = [64];
          return;
        }
        out = [0, ...dataBlock(store.read(arg))];
        return;
      case 18:
        if (idle) {
          out = [5];
          return;
        }
        if (!inRange(arg)) {
          out = [64];
          return;
        }
        readNext = arg;
        out = [0];
        return;
      case 24:
      case 25:
        if (idle) {
          out = [5];
          return;
        }
        if (!inRange(arg)) {
          out = [64];
          return;
        }
        wr = { phase: "token", multi: c === 25, block: arg };
        out = [0];
        return;
      case 32:
        eraseFrom = arg;
        out = [r1()];
        return;
      case 33:
        eraseTo = arg;
        out = [r1()];
        return;
      case 38:
        if (inRange(eraseFrom) && eraseTo >= eraseFrom) {
          store.erase(eraseFrom, Math.min(eraseTo, store.blocks - 1));
          if (onWrite) onWrite();
        }
        out = [r1(), 0, 0];
        return;
      case 55:
        app = true;
        out = [r1()];
        return;
      case 58:
        out = [r1(), idle ? 64 : 192, 255, 128, 0];
        return;
      default:
        out = [r1() | 4];
    }
  }
  function feed(b) {
    if (wr && wr.phase === "data") {
      wr.buf[wr.pos++] = b;
      if (wr.pos === BLOCK + 2) {
        const ok = inRange(wr.block) && store.write(wr.block, wr.buf);
        out = [ok ? 229 : 237, 0, 0];
        if (onWrite && ok) onWrite();
        wr = wr.multi && ok ? { phase: "token", multi: true, block: wr.block + 1 } : null;
      }
      return;
    }
    if (wr && wr.phase === "token" && cmd.length === 0) {
      if (b === (wr.multi ? 252 : 254)) {
        wr.phase = "data";
        wr.buf = new Uint8Array(BLOCK + 2);
        wr.pos = 0;
        return;
      }
      if (wr.multi && b === 253) {
        wr = null;
        out = [255, 0, 0];
        return;
      }
      if (b === 255) return;
    }
    if (cmd.length === 0) {
      if ((b & 192) !== 64) return;
      wr = null;
    }
    cmd.push(b);
    if (cmd.length === 6) {
      const c = cmd[0] & 63;
      const arg = (cmd[1] << 24 | cmd[2] << 16 | cmd[3] << 8 | cmd[4]) >>> 0;
      cmd = [];
      exec(c, arg);
    }
  }
  return {
    store,
    select(on) {
      on = !!on;
      if (on === selected) return;
      selected = on;
      if (!on) {
        cmd = [];
        out = [];
        readNext = -1;
        if (wr && wr.phase === "data") wr = null;
      }
    },
    get selected() {
      return selected;
    },
    transfer(b) {
      if (!selected) return 255;
      let r;
      if (out.length) r = out.shift();
      else if (readNext >= 0 && cmd.length === 0) {
        if (inRange(readNext)) {
          out = [254, ...store.read(readNext), 255, 255];
          readNext++;
          r = 255;
        } else {
          readNext = -1;
          r = 8;
        }
      } else r = 255;
      feed(b & 255);
      return r;
    }
  };
}

// ../web/src/sim/serialAssembler.js
function createSerialAssembler(send, {
  stream = "",
  // which UART, so two streams' open lines stay apart
  prefix = "",
  // shown before every line, e.g. '[Serial1] '
  skipEmpty = true,
  // drop blank lines (what the AVR monitor always did)
  maxLine = 4096,
  // end a line this long even without a newline
  flushMs = 50
  // send an unfinished line at most this often
} = {}) {
  let buf = "";
  let open = false;
  let sentLen = -1;
  let lastPartial = -Infinity;
  const text = () => prefix + buf.replace(/\r$/, "");
  const endLine = () => {
    if (open || !skipEmpty || buf.replace(/\r$/, "")) {
      send({ type: "serial", line: text(), partial: false, stream });
    }
    buf = "";
    open = false;
    sentLen = -1;
  };
  return {
    write(chunk) {
      for (const ch of chunk) {
        if (ch === "\n") endLine();
        else {
          buf += ch;
          if (buf.length >= maxLine) endLine();
        }
      }
    },
    // Show an unfinished line. Cheap to call often: it sends only when the
    // line grew since the last partial and flushMs has passed (or `force`,
    // which a test run uses so a paused sim shows everything printed so far).
    flush(now, force = false) {
      if (!buf || buf.length === sentLen || !force && now - lastPartial < flushMs) return;
      if (!buf.replace(/\r$/, "")) return;
      send({ type: "serial", line: text(), partial: true, stream });
      open = true;
      sentLen = buf.length;
      lastPartial = now;
    }
  };
}

// ../web/src/SimulatorWorker.js
var AVR_FREQ = 16e6;
var MCU_SPECS = {
  atmega328p: { sram: 2048, flash: 32768 },
  atmega2560: { sram: 8448, flash: 262144 }
  // sram+256 = 0x2200 > RAMEND 0x21FF
};
var pm = (port, bit, key) => ({ port, bit, key });
var UNO_PIN_MAP = [
  pm("D", 0, 0),
  pm("D", 1, 1),
  pm("D", 2, 2),
  pm("D", 3, 3),
  pm("D", 4, 4),
  pm("D", 5, 5),
  pm("D", 6, 6),
  pm("D", 7, 7),
  pm("B", 0, 8),
  pm("B", 1, 9),
  pm("B", 2, 10),
  pm("B", 3, 11),
  pm("B", 4, 12),
  pm("B", 5, 13),
  pm("C", 0, "A0"),
  pm("C", 1, "A1"),
  pm("C", 2, "A2"),
  pm("C", 3, "A3"),
  pm("C", 4, "A4"),
  pm("C", 5, "A5")
];
var UNO_PWM = /* @__PURE__ */ new Set([3, 5, 6, 9, 10, 11]);
var UNO_PORTS = ["B", "C", "D"];
var MEGA_PIN_MAP = [
  pm("E", 0, 0),
  pm("E", 1, 1),
  pm("E", 4, 2),
  pm("E", 5, 3),
  pm("G", 5, 4),
  pm("E", 3, 5),
  pm("H", 3, 6),
  pm("H", 4, 7),
  pm("H", 5, 8),
  pm("H", 6, 9),
  pm("B", 4, 10),
  pm("B", 5, 11),
  pm("B", 6, 12),
  pm("B", 7, 13),
  pm("J", 1, 14),
  pm("J", 0, 15),
  pm("H", 1, 16),
  pm("H", 0, 17),
  pm("D", 3, 18),
  pm("D", 2, 19),
  pm("D", 1, 20),
  pm("D", 0, 21),
  pm("A", 0, 22),
  pm("A", 1, 23),
  pm("A", 2, 24),
  pm("A", 3, 25),
  pm("A", 4, 26),
  pm("A", 5, 27),
  pm("A", 6, 28),
  pm("A", 7, 29),
  pm("C", 7, 30),
  pm("C", 6, 31),
  pm("C", 5, 32),
  pm("C", 4, 33),
  pm("C", 3, 34),
  pm("C", 2, 35),
  pm("C", 1, 36),
  pm("C", 0, 37),
  pm("D", 7, 38),
  pm("G", 2, 39),
  pm("G", 1, 40),
  pm("G", 0, 41),
  pm("L", 7, 42),
  pm("L", 6, 43),
  pm("L", 5, 44),
  pm("L", 4, 45),
  pm("L", 3, 46),
  pm("L", 2, 47),
  pm("L", 1, 48),
  pm("L", 0, 49),
  pm("B", 3, 50),
  pm("B", 2, 51),
  pm("B", 1, 52),
  pm("B", 0, 53),
  pm("F", 0, "A0"),
  pm("F", 1, "A1"),
  pm("F", 2, "A2"),
  pm("F", 3, "A3"),
  pm("F", 4, "A4"),
  pm("F", 5, "A5"),
  pm("F", 6, "A6"),
  pm("F", 7, "A7"),
  pm("K", 0, "A8"),
  pm("K", 1, "A9"),
  pm("K", 2, "A10"),
  pm("K", 3, "A11"),
  pm("K", 4, "A12"),
  pm("K", 5, "A13"),
  pm("K", 6, "A14"),
  pm("K", 7, "A15")
];
var MEGA_PWM = /* @__PURE__ */ new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46]);
var MEGA_PORTS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L"];
var ALL_PORT_CONFIGS = {
  A: import_avr8js.portAConfig,
  B: import_avr8js.portBConfig,
  C: import_avr8js.portCConfig,
  D: import_avr8js.portDConfig,
  E: import_avr8js.portEConfig,
  F: import_avr8js.portFConfig,
  G: import_avr8js.portGConfig,
  H: import_avr8js.portHConfig,
  J: import_avr8js.portJConfig,
  K: import_avr8js.portKConfig,
  L: import_avr8js.portLConfig
};
var MEGA_TIMER0 = { ...import_avr8js.timer0Config, compAInterrupt: 42, compBInterrupt: 44, ovfInterrupt: 46 };
var MEGA_TIMER1 = { ...import_avr8js.timer1Config, captureInterrupt: 32, compAInterrupt: 34, compBInterrupt: 36, compCInterrupt: 38, ovfInterrupt: 40 };
var MEGA_TIMER2 = { ...import_avr8js.timer2Config, compAInterrupt: 26, compBInterrupt: 28, ovfInterrupt: 30 };
var MEGA_USART0 = { ...import_avr8js.usart0Config, rxCompleteInterrupt: 50, dataRegisterEmptyInterrupt: 52, txCompleteInterrupt: 54 };
var MEGA_USART1 = { rxCompleteInterrupt: 72, dataRegisterEmptyInterrupt: 74, txCompleteInterrupt: 76, UCSRA: 200, UCSRB: 201, UCSRC: 202, UBRRL: 204, UBRRH: 205, UDR: 206 };
var MEGA_USART2 = { rxCompleteInterrupt: 102, dataRegisterEmptyInterrupt: 104, txCompleteInterrupt: 106, UCSRA: 208, UCSRB: 209, UCSRC: 210, UBRRL: 212, UBRRH: 213, UDR: 214 };
var MEGA_USART3 = { rxCompleteInterrupt: 108, dataRegisterEmptyInterrupt: 110, txCompleteInterrupt: 112, UCSRA: 304, UCSRB: 305, UCSRC: 306, UBRRL: 308, UBRRH: 309, UDR: 310 };
var MEGA_ADC_CHANNELS = (() => {
  const c = {};
  for (let i = 0; i < 8; i++) c[i] = { type: 0, channel: i };
  for (let i = 8; i < 16; i++) c[32 + (i - 8)] = { type: 0, channel: i };
  return c;
})();
var MEGA_TWI = { ...import_avr8js.twiConfig, twiInterrupt: 78 };
var MEGA_ADC = { ...import_avr8js.adcConfig, numChannels: 16, muxInputMask: 63, muxChannels: MEGA_ADC_CHANNELS, adcInterrupt: 58 };
var MEGA_TIMER3 = {
  ...import_avr8js.timer1Config,
  TCCRA: 144,
  TCCRB: 145,
  TCCRC: 146,
  TCNT: 148,
  ICR: 150,
  OCRA: 152,
  OCRB: 154,
  OCRC: 156,
  TIMSK: 113,
  TIFR: 56,
  captureInterrupt: 62,
  compAInterrupt: 64,
  compBInterrupt: 66,
  compCInterrupt: 68,
  ovfInterrupt: 70,
  compPortA: import_avr8js.portEConfig.PORT,
  compPinA: 3,
  compPortB: import_avr8js.portEConfig.PORT,
  compPinB: 4,
  compPortC: import_avr8js.portEConfig.PORT,
  compPinC: 5
};
var MEGA_TIMER4 = {
  ...import_avr8js.timer1Config,
  TCCRA: 160,
  TCCRB: 161,
  TCCRC: 162,
  TCNT: 164,
  ICR: 166,
  OCRA: 168,
  OCRB: 170,
  OCRC: 172,
  TIMSK: 114,
  TIFR: 57,
  captureInterrupt: 82,
  compAInterrupt: 84,
  compBInterrupt: 86,
  compCInterrupt: 88,
  ovfInterrupt: 90,
  compPortA: import_avr8js.portHConfig.PORT,
  compPinA: 3,
  compPortB: import_avr8js.portHConfig.PORT,
  compPinB: 4,
  compPortC: import_avr8js.portHConfig.PORT,
  compPinC: 5
};
var MEGA_TIMER5 = {
  ...import_avr8js.timer1Config,
  TCCRA: 288,
  TCCRB: 289,
  TCCRC: 290,
  TCNT: 292,
  ICR: 294,
  OCRA: 296,
  OCRB: 298,
  OCRC: 300,
  TIMSK: 115,
  TIFR: 58,
  captureInterrupt: 92,
  compAInterrupt: 94,
  compBInterrupt: 96,
  compCInterrupt: 98,
  ovfInterrupt: 100,
  compPortA: import_avr8js.portLConfig.PORT,
  compPinA: 3,
  compPortB: import_avr8js.portLConfig.PORT,
  compPinB: 4,
  compPortC: import_avr8js.portLConfig.PORT,
  compPinC: 5
};
var UNO_PWM_DUTY = {
  6: { ocr: 71, tccra: 68, shift: 6 },
  5: { ocr: 72, tccra: 68, shift: 4 },
  9: { ocr: 136, tccra: 128, shift: 6 },
  10: { ocr: 138, tccra: 128, shift: 4 },
  11: { ocr: 179, tccra: 176, shift: 6 },
  3: { ocr: 180, tccra: 176, shift: 4 }
};
var MEGA_PWM_DUTY = {
  13: { ocr: 71, tccra: 68, shift: 6 },
  4: { ocr: 72, tccra: 68, shift: 4 },
  11: { ocr: 136, tccra: 128, shift: 6 },
  12: { ocr: 138, tccra: 128, shift: 4 },
  10: { ocr: 179, tccra: 176, shift: 6 },
  9: { ocr: 180, tccra: 176, shift: 4 },
  5: { ocr: 152, tccra: 144, shift: 6 },
  2: { ocr: 154, tccra: 144, shift: 4 },
  3: { ocr: 156, tccra: 144, shift: 2 },
  6: { ocr: 168, tccra: 160, shift: 6 },
  7: { ocr: 170, tccra: 160, shift: 4 },
  8: { ocr: 172, tccra: 160, shift: 2 },
  46: { ocr: 296, tccra: 288, shift: 6 },
  45: { ocr: 298, tccra: 288, shift: 4 },
  44: { ocr: 300, tccra: 288, shift: 2 }
};
var mkInt = (index, iscOffset, interrupt, EICR) => ({ EICR, EIMSK: 61, EIFR: 60, index, iscOffset, interrupt });
var MEGA_PORTD = { ...import_avr8js.portDConfig, externalInterrupts: [
  mkInt(0, 0, 2, 105),
  mkInt(1, 2, 4, 105),
  mkInt(2, 4, 6, 105),
  mkInt(3, 6, 8, 105)
] };
var pc = (PCIE, PCMSK, vec, mask, offset) => ({ PCIE, PCICR: 104, PCIFR: 59, PCMSK, pinChangeInterrupt: vec, mask, offset });
var MEGA_PORTB = { ...import_avr8js.portBConfig, pinChange: pc(0, 107, 18, 255, 0) };
var MEGA_PORTJ = { ...import_avr8js.portJConfig, pinChange: pc(1, 108, 20, 127, 1) };
var MEGA_PORTK = { ...import_avr8js.portKConfig, pinChange: pc(2, 109, 22, 255, 0) };
var MEGA_PORTE = { ...import_avr8js.portEConfig, externalInterrupts: [
  null,
  null,
  null,
  null,
  mkInt(4, 0, 10, 106),
  mkInt(5, 2, 12, 106),
  mkInt(6, 4, 14, 106),
  mkInt(7, 6, 16, 106)
], pinChange: pc(1, 108, 20, 1, 0) };
var PIN_MAP = UNO_PIN_MAP;
var PWM_PINS = UNO_PWM;
var PORT_KEYS = UNO_PORTS;
var PWM_DUTY = UNO_PWM_DUTY;
var PORT_CONFIGS = ALL_PORT_CONFIGS;
function parseIntelHex(hexStr, flashBytes) {
  const mem = new Uint8Array(flashBytes || 32768);
  let base = 0;
  for (const line of hexStr.split("\n")) {
    const l = line.trim();
    if (l[0] !== ":") continue;
    const byteCount = parseInt(l.substring(1, 3), 16);
    const addr = parseInt(l.substring(3, 7), 16);
    const type = parseInt(l.substring(7, 9), 16);
    if (type === 2) {
      base = parseInt(l.substring(9, 13), 16) << 4;
    } else if (type === 4) {
      base = parseInt(l.substring(9, 13), 16) << 16;
    } else if (type === 0) {
      for (let i = 0; i < byteCount; i++) {
        const b = parseInt(l.substring(9 + i * 2, 11 + i * 2), 16);
        const a = base + addr + i;
        if (a < mem.length) mem[a] = b;
      }
    }
  }
  return new Uint16Array(mem.buffer);
}
var running = false;
var paused = false;
var speedMult = 1;
var simPorts = null;
var simUsart = null;
var simCpu = null;
var runBatchGlobal = null;
var maybeSendPinsGlobal = null;
var totalCyclesGlobal = 0;
var runUntil = null;
var rxQueue = [];
var simAdc = null;
var i2cSlaves = {};
var parallelLcds = [];
var oledSlaves = [];
var servoCfg = [];
var servoWatch = [];
function buildServoWatch() {
  servoWatch = servoCfg.map((s) => {
    const m = PIN_MAP[s.pin];
    return m ? { id: s.id, port: m.port, bit: m.bit, lastLevel: -1, riseCyc: 0, angle: 90, dirty: true } : null;
  }).filter(Boolean);
}
var seg7Cfg = [];
var seg7Watch = [];
function buildSeg7Watch() {
  seg7Watch = seg7Cfg.map((s) => {
    const seg = s.seg.map((p) => PIN_MAP[p]);
    const dig = s.dig.map((p) => PIN_MAP[p]);
    if (seg.some((x) => !x) || dig.some((x) => !x)) return null;
    return { id: s.id, seg, dig, cc: s.cc !== false, latched: [0, 0, 0, 0], dirty: true };
  }).filter(Boolean);
}
function seg7Check() {
  if (!seg7Watch.length || !simCpu) return;
  for (const w of seg7Watch) {
    for (let d = 0; d < 4; d++) {
      const dm = w.dig[d], dc = PORT_CONFIGS[dm.port];
      const ddr = simCpu.data[dc.DDR] >> dm.bit & 1;
      const dl = simCpu.data[dc.PORT] >> dm.bit & 1;
      const active = ddr && (w.cc ? dl === 0 : dl === 1);
      if (!active) continue;
      let byte = 0;
      for (let s = 0; s < 8; s++) {
        const sm = w.seg[s], sc = PORT_CONFIGS[sm.port];
        const sl = simCpu.data[sc.PORT] >> sm.bit & 1;
        if (w.cc ? sl === 1 : sl === 0) byte |= 1 << s;
      }
      if (byte !== w.latched[d]) {
        w.latched[d] = byte;
        w.dirty = true;
      }
    }
  }
}
var tm1637Cfg = [];
var tm1637Watch = [];
function buildTm1637Watch() {
  tm1637Watch = tm1637Cfg.map((s) => {
    const clk = PIN_MAP[s.clk], dio = PIN_MAP[s.dio];
    if (!clk || !dio) return null;
    return {
      id: s.id,
      clk,
      dio,
      lastClk: 1,
      lastDio: 1,
      bit: 0,
      cur: 0,
      addr: 0,
      state: "idle",
      ram: [0, 0, 0, 0, 0, 0],
      dirty: true
    };
  }).filter(Boolean);
}
function tm1637Byte(w, b) {
  if (w.state === "data" && w.addr < 4) {
    if (w.ram[w.addr] !== b) {
      w.ram[w.addr] = b;
      w.dirty = true;
    }
    w.addr++;
    if (w.addr >= 4) w.state = "idle";
    return;
  }
  if (w.state === "addr") {
    w.addr = b & 7;
    w.state = "data";
    return;
  }
  if (b === 64) {
    w.state = "addr";
  }
}
function odLevel(m) {
  const cfg = PORT_CONFIGS[m.port];
  const ddr = simCpu.data[cfg.DDR] >> m.bit & 1;
  return ddr ? simCpu.data[cfg.PORT] >> m.bit & 1 : 1;
}
function tm1637Check() {
  if (!tm1637Watch.length || !simCpu) return;
  for (const w of tm1637Watch) {
    const clk = odLevel(w.clk);
    const dio = odLevel(w.dio);
    if (clk === 1 && w.lastClk === 1 && dio !== w.lastDio) {
      w.bit = 0;
      w.cur = 0;
    } else if (clk === 1 && w.lastClk === 0) {
      if (w.bit < 8) {
        if (dio) w.cur |= 1 << w.bit;
        w.bit++;
        if (w.bit === 8) {
          tm1637Byte(w, w.cur);
          w.bit = 0;
          w.cur = 0;
        }
      }
    }
    w.lastClk = clk;
    w.lastDio = dio;
  }
}
var shiftregCfg = [];
var shiftregWatch = [];
var traceRequestedKeys = null;
function buildShiftregWatch() {
  shiftregWatch = shiftregCfg.map((s) => {
    const ser = PIN_MAP[s.ser], srclk = PIN_MAP[s.srclk], rclk = PIN_MAP[s.rclk];
    if (!ser || !srclk || !rclk) return null;
    return {
      id: s.id,
      ser,
      srclk,
      rclk,
      oe: PIN_MAP[s.oe],
      mr: PIN_MAP[s.mr],
      lastSrclk: 0,
      lastRclk: 0,
      cur: 0,
      latched: 0,
      oeHigh: false,
      dirty: true
    };
  }).filter(Boolean);
}
function pinLevel(m) {
  return simCpu.data[PORT_CONFIGS[m.port].PIN] >> m.bit & 1;
}
function shiftregCheck() {
  if (!shiftregWatch.length || !simCpu) return;
  for (const w of shiftregWatch) {
    if (w.mr && pinLevel(w.mr) === 0) {
      if (w.cur !== 0) w.cur = 0;
    }
    const srclk = pinLevel(w.srclk);
    if (srclk === 1 && w.lastSrclk === 0) {
      w.cur = w.cur << 1 & 255 | pinLevel(w.ser);
    }
    w.lastSrclk = srclk;
    const rclk = pinLevel(w.rclk);
    if (rclk === 1 && w.lastRclk === 0) {
      if (w.latched !== w.cur) {
        w.latched = w.cur;
        w.dirty = true;
      }
    }
    w.lastRclk = rclk;
    const oeHigh = w.oe ? pinLevel(w.oe) === 1 : false;
    if (oeHigh !== w.oeHigh) {
      w.oeHigh = oeHigh;
      w.dirty = true;
    }
  }
}
var hc165Cfg = [];
var hc165Watch = [];
function buildHc165Watch() {
  hc165Watch = hc165Cfg.map((s) => {
    const ld = PIN_MAP[s.ld], clk = PIN_MAP[s.clk], qh = PIN_MAP[s.qh];
    if (!ld || !clk || !qh) return null;
    return {
      id: s.id,
      ld,
      clk,
      qh,
      inh: PIN_MAP[s.inh],
      ser: PIN_MAP[s.ser],
      chip: makeHc165({ inputs: s.inputs }),
      lastQh: -1
    };
  }).filter(Boolean);
  hc165Check();
}
var neoCfg = [];
var neoWatch = [];
var cyclesToNs = (c) => c * 1e9 / AVR_FREQ;
function buildNeoWatch() {
  neoWatch = neoCfg.map((c) => {
    const m = PIN_MAP[c.pin];
    if (!m) return null;
    const w = { id: c.id, m, last: -1, dirty: false, pixels: null };
    w.dec = makeNeoPixelDecoder({ count: c.count || 8, onFrame: (px) => {
      w.pixels = px;
      w.dirty = true;
    } });
    return w;
  }).filter(Boolean);
}
function neoCheck() {
  if (!neoWatch.length || !simCpu) return;
  for (const w of neoWatch) {
    const lv = pinLevel(w.m);
    if (lv !== w.last) {
      w.last = lv;
      w.dec.edge(lv, cyclesToNs(simCpu.cycles));
    }
  }
}
function hc165Check() {
  if (!hc165Watch.length || !simCpu || !simPorts) return;
  for (const w of hc165Watch) {
    const q = w.chip.step({
      ld: pinLevel(w.ld),
      clk: pinLevel(w.clk),
      inh: w.inh ? pinLevel(w.inh) : 0,
      ser: w.ser ? pinLevel(w.ser) : 0
    });
    if (q !== w.lastQh) {
      w.lastQh = q;
      simPorts[w.qh.port].setPin(w.qh.bit, !!q);
    }
  }
}
var devicesById = {};
var sdCfg = [];
var sdCards = [];
var lastSdSend = 0;
function buildSdCards() {
  sdCards = sdCfg.map((c) => {
    const w = { id: c.id, cs: c.cs, dirty: false, lastWrite: 0 };
    w.card = makeSdCard(buildCard(filesFromProps(c.files)), { onWrite: () => {
      w.dirty = true;
      w.lastWrite = Date.now();
    } });
    return w;
  });
}
function sdSelectCheck() {
  if (!sdCards.length || !simCpu) return;
  for (const w of sdCards) w.card.select(sdSelected(w));
}
function sdSelected(w) {
  const m = PIN_MAP[w.cs];
  if (!m) return false;
  const cfg = PORT_CONFIGS[m.port];
  return (simCpu.data[cfg.DDR] >> m.bit & 1) === 1 && pinLevel(m) === 0;
}
function sdTransfer(v) {
  let r = 255;
  for (const w of sdCards) {
    const sel = sdSelected(w);
    w.card.select(sel);
    if (sel) r &= w.card.transfer(v);
  }
  return r;
}
function flushSdCards(force) {
  const now = Date.now();
  for (const w of sdCards) {
    if (!w.dirty || !force && now - w.lastWrite < 250) continue;
    w.dirty = false;
    const files = readCard(w.card.store).map((f) => ({ name: f.name, size: f.data.length, b64: bytesToB64(f.data) }));
    self.postMessage({ type: "sdcard", id: w.id, files });
  }
}
var traceWatch = [];
var traceBuf = [];
var TRACE_BUF_CAP = 4e3;
function buildTraceWatch(keys) {
  traceWatch = (keys === "all" ? PIN_MAP.map((p) => p.key) : keys || []).map((key) => {
    const m = PIN_MAP.find((p) => p.key === key);
    if (!m) return null;
    return { key, port: m.port, bit: m.bit, last: -1 };
  }).filter(Boolean);
  traceBuf = [];
}
function traceCheck() {
  if (!traceWatch.length || !simCpu) return;
  for (const w of traceWatch) {
    const level = pinLevel(w);
    if (level !== w.last) {
      w.last = level;
      traceBuf.push({ cycle: simCpu.cycles, key: w.key, level });
    }
  }
}
var i2cLastCycle = 0;
function i2cPush(key, level) {
  if (!traceWatch.length || !simCpu) return;
  const c = Math.max(simCpu.cycles, i2cLastCycle + 40);
  i2cLastCycle = c;
  traceBuf.push({ cycle: c, key, level });
}
function i2cSynthStart(sdaKey) {
  i2cPush(sdaKey, 0);
}
function i2cSynthByte(sdaKey, sclKey, byte, ack) {
  for (let i = 7; i >= 0; i--) {
    i2cPush(sclKey, 0);
    i2cPush(sdaKey, byte >> i & 1);
    i2cPush(sclKey, 1);
  }
  i2cPush(sclKey, 0);
  i2cPush(sdaKey, ack ? 0 : 1);
  i2cPush(sclKey, 1);
}
function i2cSynthStop(sdaKey, sclKey) {
  i2cPush(sclKey, 0);
  i2cPush(sclKey, 1);
  i2cPush(sdaKey, 1);
}
function servoCheck() {
  if (!servoWatch.length || !simCpu) return;
  for (const w of servoWatch) {
    const cfg = PORT_CONFIGS[w.port];
    if (!cfg) continue;
    const level = simCpu.data[cfg.PIN] >> w.bit & 1;
    if (level === w.lastLevel) continue;
    if (level) {
      w.riseCyc = simCpu.cycles;
    } else if (w.lastLevel === 1) {
      const us = (simCpu.cycles - w.riseCyc) / (AVR_FREQ / 1e6);
      if (us >= 400 && us <= 2600) {
        const a = Math.max(0, Math.min(180, (us - 544) / (2400 - 544) * 180));
        if (Math.abs(a - w.angle) > 0.5) {
          w.angle = a;
          w.dirty = true;
        }
      }
    }
    w.lastLevel = level;
  }
}
function gpioLevel(pin) {
  if (pin == null || !simCpu) return 0;
  const m = PIN_MAP[pin];
  if (!m) return 0;
  return simCpu.data[PORT_CONFIGS[m.port].PIN] >> m.bit & 1;
}
function makeLcdCore(id, cols, rows) {
  const ddram = new Uint8Array(128).fill(32);
  let addr = 0, fourBit = false, hi = null;
  const rowBase = [0, 64, 20, 84];
  function render() {
    const lines = [];
    for (let r = 0; r < rows; r++) {
      let s = "";
      for (let c = 0; c < cols; c++) s += String.fromCharCode(ddram[rowBase[r] + c & 127] || 32);
      lines.push(s);
    }
    self.postMessage({ type: "lcd", id, lines });
  }
  function byte(rs, b) {
    if (rs === 0) {
      if (b === 1) {
        ddram.fill(32);
        addr = 0;
      } else if ((b & 254) === 2) {
        addr = 0;
      } else if (b >= 128) {
        addr = b & 127;
      }
    } else {
      ddram[addr & 127] = b;
      addr = addr + 1 & 127;
    }
    render();
  }
  function nibble(rs, nib) {
    if (!fourBit) {
      if (rs === 0 && nib === 2) fourBit = true;
      return;
    }
    if (hi === null) {
      hi = nib;
      return;
    }
    const v = hi << 4 | nib;
    hi = null;
    byte(rs, v);
  }
  return { render, nibble };
}
function makeParallelLcd(cfg) {
  const core = makeLcdCore(cfg.id, cfg.cols, cfg.rows);
  let prevE = 0;
  function decode() {
    const e = gpioLevel(cfg.e);
    if (prevE === 1 && e === 0) {
      const nib = gpioLevel(cfg.d7) << 3 | gpioLevel(cfg.d6) << 2 | gpioLevel(cfg.d5) << 1 | gpioLevel(cfg.d4);
      core.nibble(gpioLevel(cfg.rs), nib);
    }
    prevE = e;
  }
  return { decode, render: core.render };
}
function makeI2cLcd(cfg) {
  const core = makeLcdCore(cfg.id, cfg.cols, cfg.rows);
  let pcfPrevE = 0;
  return {
    render: core.render,
    connect: () => true,
    write: (v) => {
      const rs = v & 1, e = v >> 2 & 1;
      if (pcfPrevE === 1 && e === 0) {
        const nib = (v >> 7 & 1) << 3 | (v >> 6 & 1) << 2 | (v >> 5 & 1) << 1 | v >> 4 & 1;
        core.nibble(rs, nib);
      }
      pcfPrevE = e;
      return true;
    },
    read: () => 255,
    stop: () => {
    }
  };
}
var OLED_CMD_ARGS = {
  32: 1,
  33: 2,
  34: 2,
  129: 1,
  141: 1,
  168: 1,
  211: 1,
  213: 1,
  216: 1,
  217: 1,
  218: 1,
  219: 1
};
function makeOled(cfg) {
  const w = cfg.w || 128, h = cfg.h || 64, pages = h / 8;
  const gddram = new Uint8Array(pages * w);
  const o = { id: cfg.id, w, h, on: false, invert: false, dirty: true };
  let mode = 0, cs = 0, ce = w - 1, ps = 0, pe = pages - 1, col = 0, page = 0;
  let ctrl = null, cmd = null, args = [];
  function command(v) {
    if (cmd !== null) {
      args.push(v);
      if (args.length >= OLED_CMD_ARGS[cmd]) {
        const c = cmd, a = args;
        cmd = null;
        args = [];
        if (c === 32) mode = a[0] & 3;
        else if (c === 33) {
          cs = a[0] & 127;
          ce = a[1] & 127;
          col = cs;
        } else if (c === 34) {
          ps = a[0] & 7;
          pe = a[1] & 7;
          page = ps;
        }
      }
      return;
    }
    if (v in OLED_CMD_ARGS) {
      cmd = v;
      args = [];
    } else if (v === 174 || v === 175) {
      o.on = v === 175;
      o.dirty = true;
    } else if (v === 166 || v === 167) {
      o.invert = v === 167;
      o.dirty = true;
    } else if (v >= 176 && v <= 183) page = v & 7;
    else if (v <= 15) col = col & 240 | v;
    else if (v >= 16 && v <= 31) col = (v & 15) << 4 | col & 15;
  }
  function data(v) {
    const idx = page % pages * w + col % w;
    if (gddram[idx] !== v) {
      gddram[idx] = v;
      o.dirty = true;
    }
    if (mode === 2) col = (col + 1) % w;
    else {
      col++;
      if (col > ce) {
        col = cs;
        page++;
        if (page > pe) page = ps;
      }
    }
  }
  o.connect = () => {
    ctrl = null;
    return true;
  };
  o.write = (v) => {
    if (ctrl === null) {
      ctrl = v & 192;
      return true;
    }
    if (ctrl & 64) data(v);
    else command(v);
    if (ctrl & 128) ctrl = null;
    return true;
  };
  o.read = () => 0;
  o.stop = () => {
  };
  o.fb = () => {
    let s = "";
    for (let i = 0; i < gddram.length; i++) s += String.fromCharCode(gddram[i]);
    return btoa(s);
  };
  return o;
}
function makeRtc(cfg) {
  const regs = new Uint8Array(64);
  let ptr = 0, expectPtr = false, wroteTime = false;
  let baseDate = /* @__PURE__ */ new Date(), baseMs = Date.now();
  const toBcd = (n) => (n / 10 | 0) << 4 | n % 10;
  const fromBcd = (b) => (b >> 4) * 10 + (b & 15);
  const cur = () => new Date(baseDate.getTime() + (Date.now() - baseMs));
  function refresh() {
    const d = cur();
    regs[0] = regs[0] & 128 | toBcd(d.getSeconds());
    regs[1] = toBcd(d.getMinutes());
    regs[2] = toBcd(d.getHours());
    regs[3] = toBcd(d.getDay() === 0 ? 7 : d.getDay());
    regs[4] = toBcd(d.getDate());
    regs[5] = toBcd(d.getMonth() + 1);
    regs[6] = toBcd(d.getFullYear() % 100);
  }
  function applyWrite() {
    const sec = fromBcd(regs[0] & 127), min = fromBcd(regs[1]), hr = fromBcd(regs[2] & 63);
    const date = fromBcd(regs[4]), mon = fromBcd(regs[5]) - 1, yr = 2e3 + fromBcd(regs[6]);
    baseDate = new Date(yr, mon, date, hr, min, sec);
    baseMs = Date.now();
  }
  refresh();
  return {
    connect: (write) => {
      if (write) expectPtr = true;
      else refresh();
      return true;
    },
    write: (v) => {
      if (expectPtr) {
        ptr = v & 63;
        expectPtr = false;
      } else {
        regs[ptr] = v;
        if (ptr <= 6) wroteTime = true;
        ptr = ptr + 1 & 63;
      }
      return true;
    },
    read: () => {
      const v = regs[ptr];
      ptr = ptr + 1 & 63;
      return v;
    },
    stop: () => {
      if (wroteTime) {
        applyWrite();
        wroteTime = false;
      }
    }
  };
}
function lcdDecodeAll() {
  for (const p of parallelLcds) p.decode();
}
self.onmessage = ({ data }) => {
  if (data.type === "i2c-config") {
    i2cSlaves = {};
    parallelLcds = [];
    oledSlaves = [];
    devicesById = {};
    for (const d of data.i2c || []) {
      if (d.kind === "lcd") i2cSlaves[d.addr] = makeI2cLcd(d);
      else if (d.kind === "rtc") i2cSlaves[d.addr] = makeRtc(d);
      else if (d.kind === "oled") {
        const o = makeOled(d);
        i2cSlaves[d.addr] = o;
        oledSlaves.push(o);
      } else if (d.kind === "sht31") i2cSlaves[d.addr] = devicesById[d.id] = makeSht31(d);
      else if (d.kind === "pcf8574in") i2cSlaves[d.addr] = devicesById[d.id] = makePcf8574(d);
    }
    for (const p of data.parallel || []) parallelLcds.push(makeParallelLcd(p));
    servoCfg = data.servos || [];
    buildServoWatch();
    seg7Cfg = data.seg7 || [];
    buildSeg7Watch();
    tm1637Cfg = data.tm1637 || [];
    buildTm1637Watch();
    shiftregCfg = data.shiftreg || [];
    buildShiftregWatch();
    hc165Cfg = data.hc165 || [];
    buildHc165Watch();
    neoCfg = data.neopixel || [];
    buildNeoWatch();
    sdCfg = data.sdcard || [];
    if (!simCpu) sdCards = [];
    for (const a in i2cSlaves) if (i2cSlaves[a].render) i2cSlaves[a].render();
    for (const p of parallelLcds) p.render();
    return;
  }
  if (data.type === "device-set") {
    const dev = devicesById[data.id];
    if (dev) dev.set(data.values || {});
    const w = hc165Watch.find((x) => x.id === data.id);
    if (w) {
      w.chip.set(data.values || {});
      hc165Check();
    } else {
      const c = hc165Cfg.find((x) => x.id === data.id);
      if (c) Object.assign(c, data.values || {});
    }
    return;
  }
  if (data.type === "trace-config") {
    traceRequestedKeys = data.keys || null;
    buildTraceWatch(traceRequestedKeys);
    return;
  }
  if (data.type === "reset" && simCpu) {
    simCpu.reset();
    return;
  }
  if (data.type === "pause") {
    paused = true;
    return;
  }
  if (data.type === "resume") {
    if (paused) {
      paused = false;
      runBatchGlobal?.();
    }
    return;
  }
  if (data.type === "step" && simCpu && paused) {
    (0, import_avr8js.avrInstruction)(simCpu);
    simCpu.tick();
    totalCyclesGlobal++;
    maybeSendPinsGlobal?.();
    self.postMessage({ type: "cycles", total: totalCyclesGlobal });
    return;
  }
  if (data.type === "run-until" && simCpu) {
    runUntil = Number(data.cycle) || 0;
    paused = false;
    runBatchGlobal?.();
    return;
  }
  if (data.type === "speed") {
    speedMult = data.mult;
    return;
  }
  if (data.type === "pin-set" && simPorts) {
    const p = PIN_MAP[data.pin];
    if (p) {
      simPorts[p.port].setPin(p.bit, data.high);
      traceCheck();
    }
    return;
  }
  if (data.type === "analog-set" && simAdc) {
    simAdc.channelValues[data.channel] = data.value / 1023 * 5;
    return;
  }
  if (data.type === "serial-send") {
    for (const ch of String(data.text)) {
      rxQueue.push(ch.charCodeAt(0));
    }
    return;
  }
  if (data.type === "start") {
    try {
      let maybeSendPins = function(force = false) {
        for (const key of PORT_KEYS) {
          const cfg = PORT_CONFIGS[key];
          const ddr = cpu.data[cfg.DDR];
          const port = cpu.data[cfg.PORT];
          const pin = cpu.data[cfg.PIN];
          if (ddr !== lastDDR[key] || port !== lastPORT[key] || pin !== lastPIN[key]) {
            lastDDR[key] = ddr;
            lastPORT[key] = port;
            lastPIN[key] = pin;
            pinPending = true;
          }
        }
        for (const pin in PWM_DUTY) {
          const dm = PWM_DUTY[pin];
          const v = cpu.data[dm.tccra] & 1 << dm.shift + 1 ? cpu.data[dm.ocr] : -1;
          if (v !== lastDuty[pin]) {
            lastDuty[pin] = v;
            pinPending = true;
          }
        }
        if (!pinPending && !force) return;
        const now = Date.now();
        if (!force && now - lastPinSend < MIN_PIN_INTERVAL) return;
        lastPinSend = now;
        pinPending = false;
        const pins = PIN_MAP.map((p, i) => {
          const cfg = PORT_CONFIGS[p.port];
          const mask = 1 << p.bit;
          const ddr = cpu.data[cfg.DDR];
          const pin = cpu.data[cfg.PIN];
          let duty = null;
          const dm = PWM_DUTY[i];
          if (dm && cpu.data[dm.tccra] & 1 << dm.shift + 1) duty = cpu.data[dm.ocr] / 255;
          return {
            pin: i,
            key: p.key,
            output: !!(ddr & mask),
            high: !!(pin & mask),
            pwm: PWM_PINS.has(i),
            duty
          };
        });
        self.postMessage({ type: "pins", pins });
      }, maybeSendTone = function() {
        const ocie2 = cpu.data[TIMSK2] >> 1 & 1;
        const ocie1 = cpu.data[TIMSK1] >> 1 & 1;
        const active = ocie2 || ocie1;
        if (!active) {
          if (lastToneFreq !== 0) {
            lastToneFreq = 0;
            self.postMessage({ type: "tone", frequency: 0 });
          }
          return;
        }
        let freq = 0;
        const cs2 = cpu.data[T2B] & 7;
        const wgm2 = (cpu.data[T2B] & 8) >> 1 | cpu.data[T2A] & 3;
        if (ocie2 && cs2 > 0 && wgm2 === 2 && PRE2[cs2] > 0) {
          freq = Math.round(AVR_FREQ / (2 * PRE2[cs2] * (cpu.data[OCR2] + 1)));
        } else {
          const cs1 = cpu.data[T1B] & 7;
          const wgm1 = (cpu.data[T1B] & 24) >> 1 | cpu.data[T1A] & 3;
          if (ocie1 && cs1 > 0 && wgm1 === 4 && PRE1[cs1] > 0) {
            const ocr1 = cpu.data[OCR1H] << 8 | cpu.data[OCR1L];
            freq = Math.round(AVR_FREQ / (2 * PRE1[cs1] * (ocr1 + 1)));
          }
        }
        if (freq >= 20 && freq <= 2e4 && freq !== lastToneFreq) {
          lastToneFreq = freq;
          self.postMessage({ type: "tone", frequency: freq });
        }
      }, runBatch = function() {
        if (!running || paused) return;
        try {
          const now = Date.now();
          const guardStart = now;
          if (runUntil !== null) {
            const stopAt = runUntil;
            while (cpu.cycles < stopAt) {
              for (let i = 0; i < BATCH && cpu.cycles < stopAt; i++) {
                (0, import_avr8js.avrInstruction)(cpu);
                cpu.tick();
              }
              totalCycles += BATCH;
              maybeSendTone();
              if (rxQueue.length > 0 && !usart.rxBusy) usart.writeByte(rxQueue.shift());
              if (Date.now() - guardStart > MAX_FRAME_RUN_MS) break;
            }
            lastTime = now;
          } else {
            let target;
            if (speedMult === 0) {
              target = CYCLES_PER_MS * 16;
            } else {
              let dtMs = now - lastTime;
              if (dtMs < 0) dtMs = 0;
              if (dtMs > MAX_CATCHUP_MS) dtMs = MAX_CATCHUP_MS;
              target = CYCLES_PER_MS * dtMs * speedMult;
            }
            lastTime = now;
            let ran = 0;
            while (ran < target) {
              for (let i = 0; i < BATCH; i++) {
                (0, import_avr8js.avrInstruction)(cpu);
                cpu.tick();
              }
              ran += BATCH;
              totalCycles += BATCH;
              maybeSendTone();
              if (rxQueue.length > 0 && !usart.rxBusy) {
                usart.writeByte(rxQueue.shift());
              }
              if (Date.now() - guardStart > MAX_FRAME_RUN_MS) break;
            }
          }
          totalCyclesGlobal = totalCycles;
          maybeSendPins();
          if (servoWatch.some((w) => w.dirty) && now - lastServoSend > 60) {
            lastServoSend = now;
            self.postMessage({ type: "servo", servos: servoWatch.map((w) => ({ id: w.id, angle: w.angle })) });
            servoWatch.forEach((w) => {
              w.dirty = false;
            });
          }
          if ((seg7Watch.some((w) => w.dirty) || tm1637Watch.some((w) => w.dirty)) && now - lastSegSend > 60) {
            lastSegSend = now;
            const seg = seg7Watch.map((w) => ({ id: w.id, digits: w.latched.slice() })).concat(tm1637Watch.map((w) => ({ id: w.id, digits: w.ram.slice(0, 4) })));
            self.postMessage({ type: "seg", seg });
            seg7Watch.forEach((w) => {
              w.dirty = false;
            });
            tm1637Watch.forEach((w) => {
              w.dirty = false;
            });
          }
          if (shiftregWatch.some((w) => w.dirty) && now - lastShiftregSend > 60) {
            lastShiftregSend = now;
            self.postMessage({ type: "shiftreg", regs: shiftregWatch.map((w) => ({
              id: w.id,
              bits: Array.from({ length: 8 }, (_, i) => w.latched >> i & 1),
              oe: w.oeHigh
            })) });
            shiftregWatch.forEach((w) => {
              w.dirty = false;
            });
          }
          if (neoWatch.length) {
            const tNs = cyclesToNs(cpu.cycles);
            for (const w of neoWatch) w.dec.poll(tNs);
            if (neoWatch.some((w) => w.dirty) && now - lastNeoSend > 33) {
              lastNeoSend = now;
              self.postMessage({ type: "neopixel", strips: neoWatch.filter((w) => w.dirty).map((w) => ({ id: w.id, pixels: w.pixels })) });
              neoWatch.forEach((w) => {
                w.dirty = false;
              });
            }
          }
          if (sdCards.length && now - lastSdSend > 500 && sdCards.some((w) => w.dirty)) {
            lastSdSend = now;
            flushSdCards(false);
          }
          if (traceBuf.length && (now - lastTraceSend > 50 || traceBuf.length >= TRACE_BUF_CAP)) {
            lastTraceSend = now;
            self.postMessage({ type: "trace", freq: AVR_FREQ, edges: traceBuf });
            traceBuf = [];
          }
          if (oledSlaves.some((o) => o.dirty) && now - lastOledSend > 100) {
            lastOledSend = now;
            for (const o of oledSlaves) if (o.dirty) {
              self.postMessage({ type: "oled", id: o.id, w: o.w, h: o.h, on: o.on, invert: o.invert, fb: o.fb() });
              o.dirty = false;
            }
          }
          if (now - lastCycleSend > 100) {
            lastCycleSend = now;
            self.postMessage({ type: "cycles", total: totalCycles });
          }
          if (runUntil !== null && cpu.cycles >= runUntil) {
            runUntil = null;
            paused = true;
            for (const a of serialOut) a.flush(now, true);
            maybeSendPins(true);
            flushSdCards(true);
            self.postMessage({ type: "ran", cycle: cpu.cycles, freq: AVR_FREQ });
            return;
          }
          for (const a of serialOut) a.flush(now);
          setTimeout(runBatch, 0);
        } catch (e) {
          self.postMessage({ type: "error", message: `CPU crash at cycle ${totalCycles}: ${e.message}` });
          running = false;
        }
      };
      const hexStr = atob(data.hexData);
      const spec = MCU_SPECS[data.mcu] || MCU_SPECS.atmega328p;
      const progMem = parseIntelHex(hexStr, spec.flash);
      const nonZeroWords = Array.from(progMem.slice(0, 16)).filter((w) => w !== 0).length;
      if (nonZeroWords === 0) {
        self.postMessage({ type: "error", message: "HEX parse produced empty program memory" });
        return;
      }
      const isMega = data.mcu === "atmega2560";
      PIN_MAP = isMega ? MEGA_PIN_MAP : UNO_PIN_MAP;
      PWM_PINS = isMega ? MEGA_PWM : UNO_PWM;
      PORT_KEYS = isMega ? MEGA_PORTS : UNO_PORTS;
      PWM_DUTY = isMega ? MEGA_PWM_DUTY : UNO_PWM_DUTY;
      const cpu = new import_avr8js.CPU(progMem, spec.sram);
      const portCfg = isMega ? { ...ALL_PORT_CONFIGS, B: MEGA_PORTB, D: MEGA_PORTD, E: MEGA_PORTE, J: MEGA_PORTJ, K: MEGA_PORTK } : ALL_PORT_CONFIGS;
      const ports = {};
      for (const k of PORT_KEYS) ports[k] = new import_avr8js.AVRIOPort(cpu, portCfg[k]);
      const usart = new import_avr8js.AVRUSART(cpu, isMega ? MEGA_USART0 : import_avr8js.usart0Config, AVR_FREQ);
      const adc = new import_avr8js.AVRADC(cpu, isMega ? MEGA_ADC : import_avr8js.adcConfig);
      new import_avr8js.AVRTimer(cpu, isMega ? MEGA_TIMER0 : import_avr8js.timer0Config);
      new import_avr8js.AVRTimer(cpu, isMega ? MEGA_TIMER1 : import_avr8js.timer1Config);
      new import_avr8js.AVRTimer(cpu, isMega ? MEGA_TIMER2 : import_avr8js.timer2Config);
      if (isMega) {
        new import_avr8js.AVRTimer(cpu, MEGA_TIMER3);
        new import_avr8js.AVRTimer(cpu, MEGA_TIMER4);
        new import_avr8js.AVRTimer(cpu, MEGA_TIMER5);
      }
      const clock = new import_avr8js.AVRClock(cpu, AVR_FREQ, import_avr8js.clockConfig);
      const spi = new import_avr8js.AVRSPI(cpu, import_avr8js.spiConfig, AVR_FREQ);
      spi.onByte = (value) => {
        const valueIn = sdTransfer(value);
        cpu.addClockEvent(() => spi.completeTransfer(valueIn), spi.transferCycles);
      };
      new import_avr8js.AVREEPROM(cpu, new import_avr8js.EEPROMMemoryBackend(isMega ? 4096 : 1024), import_avr8js.eepromConfig);
      new import_avr8js.AVRWatchdog(cpu, import_avr8js.watchdogConfig, clock);
      simCpu = cpu;
      simPorts = ports;
      simUsart = usart;
      simAdc = adc;
      buildServoWatch();
      buildSeg7Watch();
      buildTm1637Watch();
      buildShiftregWatch();
      buildHc165Watch();
      buildNeoWatch();
      buildSdCards();
      buildTraceWatch(traceRequestedKeys);
      const lcdListener = () => {
        lcdDecodeAll();
        servoCheck();
        seg7Check();
        tm1637Check();
        shiftregCheck();
        hc165Check();
        neoCheck();
        sdSelectCheck();
        traceCheck();
      };
      for (const k of PORT_KEYS) ports[k].addListener(lcdListener);
      const twi = new import_avr8js.AVRTWI(cpu, isMega ? MEGA_TWI : import_avr8js.twiConfig, AVR_FREQ);
      let activeSlave = null;
      const I2C_SDA_KEY = isMega ? "20" : "A4";
      const I2C_SCL_KEY = isMega ? "21" : "A5";
      twi.eventHandler = {
        start: () => {
          i2cSynthStart(I2C_SDA_KEY);
          twi.completeStart();
        },
        stop: () => {
          if (activeSlave && activeSlave.stop) activeSlave.stop();
          i2cSynthStop(I2C_SDA_KEY, I2C_SCL_KEY);
          twi.completeStop();
        },
        connectToSlave: (addr, write) => {
          activeSlave = i2cSlaves[addr] || null;
          const ok = activeSlave ? activeSlave.connect(write) : false;
          i2cSynthByte(I2C_SDA_KEY, I2C_SCL_KEY, addr << 1 | (write ? 0 : 1), ok);
          twi.completeConnect(ok);
        },
        writeByte: (v) => {
          const ok = activeSlave ? activeSlave.write(v) : false;
          i2cSynthByte(I2C_SDA_KEY, I2C_SCL_KEY, v, ok);
          twi.completeWrite(ok);
        },
        readByte: () => {
          const v = activeSlave ? activeSlave.read() : 255;
          i2cSynthByte(I2C_SDA_KEY, I2C_SCL_KEY, v, true);
          twi.completeRead(v);
        }
      };
      for (const a in i2cSlaves) if (i2cSlaves[a].render) i2cSlaves[a].render();
      for (const p of parallelLcds) p.render();
      const serialOut = [];
      const attachSerial = (u, prefix, stream) => {
        const a = createSerialAssembler((m) => self.postMessage(m), { prefix, stream });
        u.onByteTransmit = (value) => a.write(String.fromCharCode(value));
        serialOut.push(a);
      };
      attachSerial(usart, "", "");
      if (isMega) {
        attachSerial(new import_avr8js.AVRUSART(cpu, MEGA_USART1, AVR_FREQ), "[Serial1] ", "1");
        attachSerial(new import_avr8js.AVRUSART(cpu, MEGA_USART2, AVR_FREQ), "[Serial2] ", "2");
        attachSerial(new import_avr8js.AVRUSART(cpu, MEGA_USART3, AVR_FREQ), "[Serial3] ", "3");
      }
      running = true;
      paused = !!data.startPaused;
      runUntil = null;
      self.postMessage({ type: "started", freq: AVR_FREQ });
      const lastDDR = {};
      const lastPORT = {};
      const lastPIN = {};
      for (const k of PORT_KEYS) {
        lastDDR[k] = -1;
        lastPORT[k] = -1;
        lastPIN[k] = -1;
      }
      const lastDuty = {};
      const MIN_PIN_INTERVAL = 40;
      let lastPinSend = 0;
      let pinPending = false;
      maybeSendPinsGlobal = maybeSendPins;
      const T2A = 176, T2B = 177, OCR2 = 179, TIMSK2 = 112;
      const T1A = 128, T1B = 129, OCR1L = 136, OCR1H = 137, TIMSK1 = 111;
      const PRE2 = [0, 1, 8, 32, 64, 128, 256, 1024];
      const PRE1 = [0, 1, 8, 64, 256, 1024, 0, 0];
      let lastToneFreq = 0;
      let totalCycles = 0;
      totalCyclesGlobal = 0;
      const BATCH = 500;
      const CYCLES_PER_MS = AVR_FREQ / 1e3;
      const MAX_CATCHUP_MS = 40;
      const MAX_FRAME_RUN_MS = 90;
      let lastTime = Date.now();
      let lastCycleSend = 0;
      let lastServoSend = 0;
      let lastSegSend = 0;
      let lastOledSend = 0;
      let lastShiftregSend = 0;
      let lastNeoSend = 0;
      let lastTraceSend = 0;
      runBatchGlobal = runBatch;
      lastTime = Date.now();
      runBatch();
    } catch (e) {
      self.postMessage({ type: "error", message: e.message });
    }
  }
  if (data.type === "stop") {
    flushSdCards(true);
    sdCards = [];
    running = false;
    paused = false;
    simPorts = null;
    simUsart = null;
    simAdc = null;
    simCpu = null;
    runBatchGlobal = null;
    maybeSendPinsGlobal = null;
    totalCyclesGlobal = 0;
    runUntil = null;
    rxQueue = [];
    i2cSlaves = {};
    devicesById = {};
    parallelLcds = [];
    servoWatch = [];
    seg7Watch = [];
    tm1637Watch = [];
    shiftregWatch = [];
    hc165Watch = [];
    traceWatch = [];
    traceBuf = [];
    i2cLastCycle = 0;
    self.postMessage({ type: "stopped" });
  }
};
