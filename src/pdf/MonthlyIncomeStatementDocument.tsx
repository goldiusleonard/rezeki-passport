import React from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { MonthlyIncomeStatement } from "@/contracts";
import { formatMoneyMyr } from "@/lib/income-statement";

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#16233F",
  },
  headerBrand: {
    fontSize: 9,
    letterSpacing: 1.2,
    color: "#8B7355",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 16 },
  section: { marginBottom: 14 },
  label: {
    fontSize: 8,
    color: "#5C6B7A",
    marginBottom: 2,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  muted: { color: "#5C6B7A" },
  summaryBox: {
    borderWidth: 1,
    borderColor: "#D6C8B0",
    padding: 10,
    marginBottom: 14,
    backgroundColor: "#F7F3EC",
  },
  summaryTotal: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#16233F",
    paddingBottom: 4,
    marginBottom: 4,
    fontFamily: "Helvetica-Bold",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#E5DDD0",
    paddingVertical: 4,
  },
  colDate: { width: "18%" },
  colSource: { width: "22%" },
  colDesc: { width: "30%" },
  colStatus: { width: "15%" },
  colAmount: { width: "15%", textAlign: "right" },
  footer: {
    position: "absolute",
    left: 40,
    right: 40,
    bottom: 24,
    fontSize: 8,
    color: "#5C6B7A",
    lineHeight: 1.4,
    paddingRight: 48,
  },
  pageNumber: { position: "absolute", right: 40, bottom: 24, fontSize: 8, color: "#5C6B7A" },
});

function display(value: string | null | undefined): string {
  return value && value.trim() ? value : "—";
}

function formatGeneratedAt(iso: string): string {
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function MonthlyIncomeStatementDocument({
  statement,
}: {
  statement: MonthlyIncomeStatement;
}) {
  return (
    <Document
      title={`Monthly Income Statement ${statement.period.month}`}
      author="Rezeki Passport"
      subject="Monthly Income Statement"
    >
      <Page size="A4" style={styles.page} wrap>
        <Text style={styles.headerBrand}>Rezeki Passport</Text>
        <Text style={styles.title}>{statement.title}</Text>

        <View style={styles.section}>
          <Text style={styles.label}>Holder</Text>
          <Text>Name: {display(statement.identity.name)}</Text>
          <Text>Passport No.: {display(statement.identity.passportNumber)}</Text>
          <Text>Email: {display(statement.identity.email)}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Period</Text>
          <Text>
            {statement.period.startDate} – {statement.period.endDate}
          </Text>
          <Text style={styles.muted}>Generated: {formatGeneratedAt(statement.generatedAt)} (MYT)</Text>
        </View>

        <View style={styles.summaryBox}>
          <View style={styles.row}>
            <Text>Grand total (MYR)</Text>
            <Text style={styles.summaryTotal}>RM {formatMoneyMyr(statement.grandTotal)}</Text>
          </View>
          <Text>Entries: {statement.entryCount}</Text>
          {statement.sourceTotals.map((source) => (
            <View key={source.sourceType} style={styles.row}>
              <Text style={styles.muted}>
                {source.sourceLabel} ({source.count})
              </Text>
              <Text>RM {formatMoneyMyr(source.total)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDate}>Date</Text>
          <Text style={styles.colSource}>Source</Text>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colStatus}>Status</Text>
          <Text style={styles.colAmount}>Amount (RM)</Text>
        </View>

        {statement.lineItems.length === 0 ? (
          <Text style={styles.muted}>No income recorded for this month.</Text>
        ) : (
          statement.lineItems.map((item, index) => (
            <View key={`${item.occurredOn}-${index}`} style={styles.tableRow} wrap={false}>
              <Text style={styles.colDate}>{item.occurredOn}</Text>
              <Text style={styles.colSource}>{item.sourceLabel}</Text>
              <Text style={styles.colDesc}>{display(item.description)}</Text>
              <Text style={[styles.colStatus, item.isVerified ? { color: "#1F7A4D" } : { color: "#A66A00" }]}>{item.isVerified ? "Verified" : "Unverified"}</Text>
              <Text style={styles.colAmount}>{formatMoneyMyr(item.amount)}</Text>
            </View>
          ))
        )}

        <Text style={styles.footer} fixed>
          {statement.disclaimer}
        </Text>
        <Text
          style={styles.pageNumber}
          fixed
          render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
        />
      </Page>
    </Document>
  );
}
