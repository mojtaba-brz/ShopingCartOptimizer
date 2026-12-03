import unittest

from cartoptimizer.account import validate_transfer
from cartoptimizer.models import ValidationError


class CartTransferValidationTests(unittest.TestCase):
    def setUp(self):
        self.delivery = dict(location='ارسال به ونک', coordinates='35.75|51.4', shipment_type='on_demand')
        self.item = dict(title='شیر یک لیتری', store_name='نمونه', store_id='s1', product_id='p1', quantity=3, search_query='شیر')

    def test_valid_selection(self):
        self.assertEqual(validate_transfer(dict(items=[self.item], delivery=self.delivery), self.delivery), [self.item])

    def test_duplicate_identity_rejected(self):
        with self.assertRaises(ValidationError):
            validate_transfer(dict(items=[self.item, {**self.item, 'title':'شير یک لیتری'}], delivery=self.delivery), self.delivery)

    def test_reject_bad_count_or_store(self):
        for changed in ({'quantity':True}, {'quantity':0}, {'quantity':751}, {'store_id':'../other'}, {'product_id':'/x'}):
            with self.subTest(changed=changed), self.assertRaises(ValidationError):
                validate_transfer(dict(items=[{**self.item, **changed}], delivery=self.delivery), self.delivery)

    def test_reject_changed_delivery(self):
        with self.assertRaises(ValidationError):
            validate_transfer(dict(items=[self.item], delivery={**self.delivery, 'coordinates':'35.76|51.4'}), self.delivery)
