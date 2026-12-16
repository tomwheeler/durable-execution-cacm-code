from bankingapi import BankingService


def transfer_money():
    source_bank = BankingService("api.miami-bank.example.com")
    conf1 = source_bank.withdraw("A123", 100)
    print("Completed withdrawal")
    target_bank = BankingService("api.seattle-bank.example.com")
    conf2 = target_bank.deposit("B789", 100)
    print("Completed deposit")
    return f"SUCCESS: Withdrawal ({conf1}), Deposit ({conf2})"


if __name__ == "__main__":
    print(transfer_money())
