import { Module } from '@nestjs/common';

import { TokensModule } from '../auth/tokens.module';
import { GatewayModule } from '../gateway/gateway.module';
import { PaymentCreationService } from './payment-creation.service';
import { PaymentCursor } from './payment-cursor';
import { PaymentHistoryService } from './payment-history.service';
import { PaymentsController } from './payments.controller';
import { TransactionPresenter } from './transaction.presenter';
import { TransactionsRepository } from './transactions.repository';

@Module({
  imports: [TokensModule, GatewayModule],
  controllers: [PaymentsController],
  providers: [
    PaymentCreationService,
    PaymentHistoryService,
    TransactionPresenter,
    PaymentCursor,
    TransactionsRepository,
  ],
  exports: [PaymentCreationService, PaymentHistoryService],
})
export class PaymentsModule {}
