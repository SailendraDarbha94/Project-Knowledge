import { Module } from '@nestjs/common';
import { ClaudeRecapWriter } from './claude-recap-writer.js';
import { RecapWriter } from './recap-writer.js';
import { RecapsController } from './recaps.controller.js';
import { RecapsService } from './recaps.service.js';

/** "Catch me up": AI-written recaps of storylines. */
@Module({
  controllers: [RecapsController],
  providers: [RecapsService, { provide: RecapWriter, useClass: ClaudeRecapWriter }],
  // A storyline says whether a recap of it can be asked for.
  exports: [RecapsService],
})
export class RecapsModule {}
