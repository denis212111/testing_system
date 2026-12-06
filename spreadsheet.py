from io import BytesIO
from xml.etree.ElementTree import Element, SubElement, tostring
from zipfile import ZIP_DEFLATED, ZipFile

SHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
CONTENT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"


def worksheet(rows, widths, percent_column=None):
    sheet = Element("worksheet", xmlns=SHEET_NS)
    columns = SubElement(sheet, "cols")
    for number, width in enumerate(widths, start=1):
        SubElement(columns, "col", min=str(number), max=str(number), width=str(width), customWidth="1")
    data = SubElement(sheet, "sheetData")
    for row_number, values in enumerate(rows, start=1):
        row = SubElement(data, "row", r=str(row_number))
        for column, value in enumerate(values, start=1):
            cell = SubElement(row, "c", r=f"{chr(64 + column)}{row_number}")
            if row_number == 1:
                cell.set("s", "1")
            if isinstance(value, str):
                cell.set("t", "inlineStr")
                SubElement(SubElement(cell, "is"), "t").text = value
            else:
                if column == percent_column:
                    cell.set("s", "2")
                SubElement(cell, "v").text = str(value)
    SubElement(sheet, "autoFilter", ref=f"A1:{chr(64 + len(widths))}{len(rows)}")
    return sheet


def results_workbook(attempts, statistics, zone):
    results = [("Студент", "Баллы", "Всего", "Процент", f"Дата и время ({zone.key})")]
    for attempt in attempts:
        results.append((
            attempt["username"], attempt["score"], attempt["total"], attempt["score"] / attempt["total"],
            attempt["submitted_at"].astimezone(zone).strftime("%d.%m.%Y %H:%M"),
        ))
    questions = [("Вопрос", "С ответами в базе", "Верно", "Ошибки", "Пропуски")]
    questions.extend(
        (item["prompt"], item["recorded"], item["correct"], item["wrong"], item["skipped"])
        for item in statistics
    )
    workbook = Element("workbook", {"xmlns": SHEET_NS, "xmlns:r": REL_NS})
    sheets = SubElement(workbook, "sheets")
    relationships = Element("Relationships", xmlns=PACKAGE_REL_NS)
    contents = Element("Types", xmlns=CONTENT_NS)
    SubElement(contents, "Default", Extension="rels", ContentType="application/vnd.openxmlformats-package.relationships+xml")
    SubElement(contents, "Default", Extension="xml", ContentType="application/xml")
    root_rels = Element("Relationships", xmlns=PACKAGE_REL_NS)
    SubElement(root_rels, "Relationship", Id="rId1", Type=f"{REL_NS}/officeDocument", Target="xl/workbook.xml")

    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for index, (name, sheet) in enumerate((
            ("Результаты", worksheet(results, (30, 12, 12, 14, 33), percent_column=4)),
            ("По вопросам", worksheet(questions, (60, 22, 12, 12, 12))),
        ), start=1):
            target = f"worksheets/sheet{index}.xml"
            rel_id = f"rId{index}"
            SubElement(sheets, "sheet", {"name": name, "sheetId": str(index), "r:id": rel_id})
            SubElement(relationships, "Relationship", Id=rel_id, Type=f"{REL_NS}/worksheet", Target=target)
            SubElement(contents, "Override", PartName=f"/xl/{target}",
                       ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml")
            archive.writestr(f"xl/{target}", tostring(sheet, encoding="utf-8"))

        SubElement(relationships, "Relationship", Id="rId3", Type=f"{REL_NS}/styles", Target="styles.xml")
        SubElement(contents, "Override", PartName="/xl/workbook.xml",
                   ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")
        SubElement(contents, "Override", PartName="/xl/styles.xml",
                   ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml")
        for path, element in (
            ("_rels/.rels", root_rels), ("xl/workbook.xml", workbook),
            ("xl/_rels/workbook.xml.rels", relationships), ("[Content_Types].xml", contents),
        ):
            archive.writestr(path, tostring(element, encoding="utf-8"))

        archive.writestr("xl/styles.xml", f"""<styleSheet xmlns="{SHEET_NS}">
          <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
          <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
          <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
          <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
          <cellXfs count="3">
            <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
            <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
            <xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
          </cellXfs>
          <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
        </styleSheet>""")
    output.seek(0)
    return output
