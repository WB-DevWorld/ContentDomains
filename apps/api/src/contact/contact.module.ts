import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseService } from '../database.js';
import { ContactController } from './contact.controller.js';
import { ContactService } from './contact.js';

// Contact Matlao (M-137): the Help page form, a member's own messages and Admin > Contact.
@Module({
  imports: [AuthModule],
  controllers: [ContactController],
  providers: [{ provide: ContactService, inject: [DatabaseService], useFactory: (db: DatabaseService) => new ContactService(db) }],
})
export class ContactModule {}
