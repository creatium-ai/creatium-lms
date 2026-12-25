<#-- Keycloak's own page for the code of an authenticator app, with a title that says it is the next
step, a line that says what to do, and what to do without the phone. Compare it with
theme/keycloak.v2/login/login-otp.ftl when Keycloak is upgraded. -->
<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#-- The page then has the person's name above the form, and the line belongs right under the title. -->
<#assign named = auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('totp'); section>
<#if section == named?then("show-username", "form")>
  <#-- Our emailed-code add-on says when the code from the email was right just now. -->
  <p id="lms-next-step">${msg((lmsEmailCodeRight!false)?then("nextStepAfterEmail", "nextStep"))}</p>
</#if>
<#if section == "header">
  ${msg("nextStepTitle")}
<#elseif section == "form">
  <form id="kc-otp-login-form" class="${properties.kcFormClass!}" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
    <input id="selectedCredentialId" type="hidden" name="selectedCredentialId" value="${otpLogin.selectedCredentialId!''}">
    <#if otpLogin.userOtpCredentials?size gt 1>
      <div class="${properties.kcFormGroupClass!}">
        <div class="${properties.kcInputWrapperClass!}">
          <#list otpLogin.userOtpCredentials as otpCredential>
            <div id="kc-otp-credential-${otpCredential?index}" class="${properties.kcLoginOTPListClass!}" onclick="toggleOTP(${otpCredential?index}, '${otpCredential.id}')">
              <span class="${properties.kcLoginOTPListItemHeaderClass!}">
                <span class="${properties.kcLoginOTPListItemIconBodyClass!}">
                  <i class="${properties.kcLoginOTPListItemIconClass!}" aria-hidden="true"></i>
                </span>
                <span class="${properties.kcLoginOTPListItemTitleClass!}">${otpCredential.userLabel}</span>
              </span>
            </div>
          </#list>
        </div>
      </div>
    </#if>
    <@field.input name="otp" label=msg("loginOtpOneTime") autocomplete="one-time-code" fieldName="totp" autofocus=true />
    <@buttons.loginButton />
  </form>
  <p id="lms-no-phone">${msg("nextStepNoPhone")}</p>
  <script>
    <#outputformat "JavaScript">
    function toggleOTP(index, value) {
      document.getElementById("selectedCredentialId").value = value;
      const selected = ${properties.kcLoginOTPListSelectedClass!?c};
      Array.from(document.getElementsByClassName(selected)).forEach((item) => item.classList.remove(selected));
      document.getElementById("kc-otp-credential-" + index).classList.add(selected);
    }
    </#outputformat>
  </script>
</#if>
</@layout.registrationLayout>
