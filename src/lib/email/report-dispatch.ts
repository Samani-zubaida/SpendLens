import {
  sendReportEmail,
  type SendReportEmailInput,
  type SendReportEmailResult,
} from "./send-report-email";

export interface ReportPersistenceWithEmailResult<TReport> {
  reportSaved: true;
  report: TReport;
  email: SendReportEmailResult;
}

/**
 * Decouples report persistence from Gmail SMTP email delivery so a successfully
 * saved report remains saved and intact even if email dispatch returns an error
 * or throws unexpectedly.
 */
export async function persistReportAndDispatchEmail<TReport>(params: {
  saveReport: () => Promise<TReport>;
  emailInput: SendReportEmailInput;
  sendEmailFn?: (
    input: SendReportEmailInput
  ) => Promise<SendReportEmailResult>;
}): Promise<ReportPersistenceWithEmailResult<TReport>> {
  const report = await params.saveReport();
  const dispatch = params.sendEmailFn ?? ((input) => sendReportEmail(input));

  try {
    const emailResult = await dispatch(params.emailInput);
    return {
      reportSaved: true,
      report,
      email: emailResult,
    };
  } catch {
    return {
      reportSaved: true,
      report,
      email: {
        ok: false,
        status: "failed",
        code: "EMAIL_DELIVERY_FAILED",
        httpStatus: 502,
        message:
          "Report saved successfully, but email delivery failed unexpectedly.",
      },
    };
  }
}
