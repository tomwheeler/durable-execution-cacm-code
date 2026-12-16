from datetime import timedelta
from temporalio import workflow
from temporalio.exceptions import ActivityError

# Pass these imports through the sandbox without reloading the modules
with workflow.unsafe.imports_passed_through():
    from activities import validate_coupon, charge_customer, refund_customer, send_email
    from shared import PaymentInput, Receipt, BookOrder


@workflow.defn
class BookOrderWorkflow:
    @workflow.run
    async def process_order(self, order: BookOrder) -> Receipt:
        total = sum(item.price for item in order.items)
        workflow.logger.info(f"Before discount, total price for order is: {total} cents")
        if order.coupon_code:
            discount = await workflow.execute_activity(validate_coupon,
                order.coupon_code, start_to_close_timeout=timedelta(seconds=10))
            workflow.logger.info(f"applying {discount}% discount")
            total -= round(total * discount / 100)
            workflow.logger.info(f"Final price is: {total}")

        payment = PaymentInput(order.order_number, order.payment_card_number,
                               "Order #" + order.order_number, total)
        conf = await workflow.execute_activity(charge_customer, payment,
            start_to_close_timeout=timedelta(seconds=30))
        receipt = Receipt(order.order_number, total, conf, order.email_addr)
        try:
            await workflow.execute_activity(send_email, receipt,
                start_to_close_timeout=timedelta(seconds=15))
        except ActivityError:  # saga pattern: compensate upon failure
            workflow.logger.warning("Email delivery failed; issuing refund")
            receipt.payment_confirmation = await workflow.execute_activity(
                refund_customer, payment, start_to_close_timeout=timedelta(seconds=30))
            receipt.amount_charged = 0
        return receipt
