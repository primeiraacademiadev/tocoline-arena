"""Synthetic wire fixtures derived from adapter builders and resource readers."""
import json
import unittest
from pathlib import Path
from openapi_schema_validator import OAS30Validator
from jsonschema import RefResolver

SPEC = json.loads((Path(__file__).resolve().parents[1] / "contracts/toconline.openapi.json").read_text())
JSON = "application/json"
VENDOR = "application/vnd.api+json"
FORM = "application/x-www-form-urlencoded"

def request(path, method, media=VENDOR):
    return SPEC["paths"][path][method]["requestBody"]["content"][media]["schema"]

def response(path, method="get", status="200", media=JSON):
    return SPEC["paths"][path][method]["responses"][status]["content"][media]["schema"]

def resource(kind, attrs, ident="synthetic-1"):
    return {"id": ident, "type": kind, "attributes": attrs}

class WirePayloads(unittest.TestCase):
    def check(self, schema, value, valid=True):
        errors = list(OAS30Validator(schema, resolver=RefResolver.from_schema(SPEC)).iter_errors(value))
        self.assertEqual(not errors, valid, str(errors))

    def test_oauth(self):
        schema = request("/oauth/token", "post", FORM)
        for grant, field in [("authorization_code", "code"), ("refresh_token", "refresh_token")]:
            with self.subTest(grant=grant):
                self.check(schema, {"grant_type": grant, field: "synthetic", "scope": "commercial"})
                self.check(schema, {"grant_type": grant, "scope": "commercial"}, False)
        self.check(response("/oauth/token", "post"), {"access_token":"synthetic", "expires_in":3600, "refresh_token":"synthetic-refresh", "token_type":"Bearer"})

    def test_master_data(self):
        for kind, attrs in [
            ("customers", {"tax_registration_number":"000000000","business_name":"Synthetic customer","country_iso_alpha_2":"PT"}),
            ("products", {"type":"Product","item_code":"P1","item_description":"Synthetic product","sales_price":12.5,"sales_price_includes_vat":False,"tax_code":"NOR"}),
            ("services", {"type":"Service","item_code":"S1","item_description":"Synthetic service","sales_price":12.5,"sales_price_includes_vat":True,"tax_code":"NOR"}),
            ("addresses", {"addressable_type":"Customer","addressable_id":"c1","address_detail":"Synthetic street","postcode":"0000-000","city":"Synthetic city","country_id":"pt"}),
        ]:
            with self.subTest(kind=kind):
                path="/api/"+kind
                self.check(request(path,"post"),{"data":{"type":kind,"attributes":attrs}})
                self.check(request(path,"post"),{"data":{"type":kind}},False)
                if kind!="customers":
                    self.check(request(path,"patch"),{"data":{"type":kind,"id":"1","attributes":attrs}})
                    self.check(request(path,"patch"),{"data":{"type":kind,"attributes":attrs}},False)
                else:
                    self.check(request(path+"/{id}","patch"),{"data":{"type":kind,"attributes":{"business_name":"Updated"}}})
                r=resource(kind,attrs)
                for value in [r, {"data":r}, [r], {"data":[r]}]:
                    self.check(response(path+"/{id}"),value)
                if kind!="addresses":
                    self.check(response(path),{"data":[r],"links":{"next":None}})

    def test_fiscal_writes(self):
        p="/api/v1/commercial_sales_documents"
        line={"item_type":"Service","item_code":"S1","description":"Synthetic service","quantity":1,"unit_price":25,"tax_code":"NOR","tax_percentage":23,"tax_country_region":"PT"}
        base={"document_type":"FT","date":"2026-01-01","currency_iso_code":"EUR","vat_included_prices":False,"external_reference":"synthetic-ref","lines":[line]}
        for customer in [{"customer_id":"c1"},{"customer_tax_registration_number":"000000000","customer_business_name":"Synthetic customer"}]:
            self.check(request(p,"post"),{**base,**customer})
        self.check(request(p,"post"),base,False)
        self.check(request(p,"post"),{**base,"customer_id":"c1","lines":[]},False)
        p="/api/v1/commercial_sales_receipts"
        receipt={"date":"2026-01-01","customer_id":"c1","payment_mechanism":"TR","lines":[{"receivable_type":"Document","receivable_id":"i1","received_value":12.5}]}
        self.check(request(p,"post"),receipt)
        self.check(request(p,"post"),{**receipt,"lines":[]},False)

    def test_fiscal_reads(self):
        for path,kind,attrs in [
            ("/api/v1/commercial_sales_documents","commercial_sales_documents",{"document_type":"FT","document_no":None,"gross_total":"30.75","pending_total":12.5,"external_reference":"synthetic-ref","parent_documents_ids":None}),
            ("/api/v1/commercial_sales_receipts","commercial_sales_receipts",{"customer_id":1,"gross_total":"12.50","deleted":False}),
            ("/api/commercial_sales_document_lines","commercial_sales_document_lines",{"document_id":"i1","quantity":"1","unit_price":25}),
        ]:
            with self.subTest(kind=kind):
                r=resource(kind,attrs)
                flat={"id":1,**attrs}
                for value in [[r],{"data":[flat]},{"data":r,"links":{"next":False}},{"data":[]}, {"data":None}]:
                    self.check(response(path),value)
                if kind!="commercial_sales_document_lines":
                    for value in [r,flat,[r],{"data":r},{"data":[flat]}]:
                        self.check(response(path+"/{id}"),value)

    def test_reference_and_print(self):
        for path,kind,attrs in [
            ("/api/countries","countries",{"iso_alpha_2":"PT"}),
            ("/api/tax_exemption_reasons","tax_exemption_reasons",{"code":"M01","description":"Synthetic exemption"}),
        ]:
            self.check(response(path),{"data":[resource(kind,attrs)]})
        currency={**resource("currencies",{"iso_code":"EUR","symbol":"€"},"1"),"relationships":{"country":{"data":{"type":"countries","id":"pt"}}}}
        self.check(response("/api/currencies"),{"data":[currency]})
        self.check(response("/api/currencies/{id}"),{"data":currency})
        for url in ["http://example.invalid/public-file/synthetic",{"scheme":"http","host":"example.invalid","port":"8080","path":"/public-file/synthetic"}]:
            self.check(response("/api/url_for_print/{id}"),{"data":resource("url_for_print",{"url":url})})

if __name__=="__main__":
    unittest.main()
