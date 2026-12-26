import { Controller, Header, HttpCode, Param, Post } from '@nestjs/common';
import { slugSchema, type RecapState } from '@yggdrasil/shared';
import { RecapsService } from './recaps.service.js';

@Controller()
export class RecapsController {
  constructor(private readonly recaps: RecapsService) {}

  /**
   * "Catch me up": asks for the recap of a storyline. Answers with it, or
   * with word that it is being written, in which case the same request a few
   * seconds later gets further. A POST because the first one for each state
   * of a storyline has the recap written, which costs money; the answer
   * differs from one moment to the next, so nothing may keep it.
   */
  @Post('branches/:slug/recap')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  ask(@Param('slug', { schema: slugSchema }) slug: string): Promise<RecapState> {
    return this.recaps.ask(slug);
  }
}
