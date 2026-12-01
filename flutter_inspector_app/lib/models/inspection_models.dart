class UserAccount {
  final String uid;
  final String username;
  final String role;
  final String roleLabel;
  final String displayName;
  final String boundGmail;

  UserAccount({
    required this.uid,
    required this.username,
    required this.role,
    required this.roleLabel,
    required this.displayName,
    required this.boundGmail,
  });

  factory UserAccount.fromJson(Map<String, dynamic> json) {
    return UserAccount(
      uid: json['uid'] ?? '',
      username: json['username'] ?? '',
      role: json['role'] ?? 'inspector',
      roleLabel: json['roleLabel'] ?? '',
      displayName: json['displayName'] ?? '',
      boundGmail: json['boundGmail'] ?? '',
    );
  }
}

class MeetEvent {
  final String id;
  final String eventCode;
  final String title;
  final String clientEmail;
  final String inspectorEmail;
  final String propertyAddress;
  final String startTime;
  final String meetUri;
  final String status;
  final String summaryNote;

  MeetEvent({
    required this.id,
    required this.eventCode,
    required this.title,
    required this.clientEmail,
    required this.inspectorEmail,
    required this.propertyAddress,
    required this.startTime,
    required this.meetUri,
    required this.status,
    required this.summaryNote,
  });

  factory MeetEvent.fromJson(Map<String, dynamic> json) {
    return MeetEvent(
      id: json['id'] ?? '',
      eventCode: json['eventCode'] ?? '',
      title: json['title'] ?? '',
      clientEmail: json['clientEmail'] ?? '',
      inspectorEmail: json['inspectorEmail'] ?? '',
      propertyAddress: json['propertyAddress'] ?? '',
      startTime: json['startTime'] ?? '',
      meetUri: json['meetUri'] ?? '',
      status: json['status'] ?? 'scheduled',
      summaryNote: json['summaryNote'] ?? '',
    );
  }
}

class ThirdPartyContact {
  final String id;
  final String partyType;
  final String contactName;
  final String contactPhone;
  final String contactMethod;
  final bool appointmentConfirmed;
  final String appointmentDateTime;
  final String meetingLocation;
  final String memo;

  ThirdPartyContact({
    required this.id,
    required this.partyType,
    required this.contactName,
    required this.contactPhone,
    required this.contactMethod,
    required this.appointmentConfirmed,
    required this.appointmentDateTime,
    required this.meetingLocation,
    required this.memo,
  });

  factory ThirdPartyContact.fromJson(Map<String, dynamic> json) {
    return ThirdPartyContact(
      id: json['id'] ?? '',
      partyType: json['partyType'] ?? '',
      contactName: json['contactName'] ?? '',
      contactPhone: json['contactPhone'] ?? '',
      contactMethod: json['contactMethod'] ?? '전화',
      appointmentConfirmed: json['appointmentConfirmed'] == true,
      appointmentDateTime: json['appointmentDateTime'] ?? '',
      meetingLocation: json['meetingLocation'] ?? '',
      memo: json['memo'] ?? '',
    );
  }
}

class FieldMediaRecord {
  final String id;
  final String type;
  final String zone;
  final String title;
  final String url;
  final String note;
  final String capturedAt;

  FieldMediaRecord({
    required this.id,
    required this.type,
    required this.zone,
    required this.title,
    required this.url,
    required this.note,
    required this.capturedAt,
  });

  factory FieldMediaRecord.fromJson(Map<String, dynamic> json) {
    return FieldMediaRecord(
      id: json['id'] ?? '',
      type: json['type'] ?? 'photo',
      zone: json['zone'] ?? '',
      title: json['title'] ?? '',
      url: json['url'] ?? '',
      note: json['note'] ?? '',
      capturedAt: json['capturedAt'] ?? '',
    );
  }
}

class InspectionReport {
  final String id;
  final String reportCode;
  final String serviceId;
  final String serviceTitle;
  final String propertyAddress;
  final String unitNumber;
  final String scheduledDate;
  final String status;
  final String overallSummary;
  final String recommendedActions;
  final String revisionResponse;
  final String revisionReason;
  final List<ThirdPartyContact> thirdPartyContacts;
  final List<FieldMediaRecord> mediaRecords;

  InspectionReport({
    required this.id,
    required this.reportCode,
    required this.serviceId,
    required this.serviceTitle,
    required this.propertyAddress,
    required this.unitNumber,
    required this.scheduledDate,
    required this.status,
    required this.overallSummary,
    required this.recommendedActions,
    required this.revisionResponse,
    required this.revisionReason,
    required this.thirdPartyContacts,
    required this.mediaRecords,
  });

  factory InspectionReport.fromJson(Map<String, dynamic> json) {
    final managerReview = json['managerReview'] as Map<String, dynamic>?;
    final clientReview = json['clientReview'] as Map<String, dynamic>?;
    String reason = '';
    if (clientReview != null && clientReview['decision'] == 'revision_requested') {
      reason = clientReview['comment'] ?? '';
    } else if (managerReview != null && managerReview['decision'] == 'revision_requested') {
      reason = managerReview['comment'] ?? '';
    }
    return InspectionReport(
      id: json['id'] ?? '',
      reportCode: json['reportCode'] ?? '',
      serviceId: json['serviceId'] ?? 'general',
      serviceTitle: json['serviceTitle'] ?? '',
      propertyAddress: json['propertyAddress'] ?? '',
      unitNumber: json['unitNumber'] ?? '',
      scheduledDate: json['scheduledDate'] ?? '',
      status: json['status'] ?? 'draft',
      overallSummary: json['overallSummary'] ?? '',
      recommendedActions: json['recommendedActions'] ?? '',
      revisionResponse: json['revisionResponse'] ?? '',
      revisionReason: reason,
      thirdPartyContacts: (json['thirdPartyContacts'] as List? ?? [])
          .map((e) => ThirdPartyContact.fromJson(e))
          .toList(),
      mediaRecords: (json['mediaRecords'] as List? ?? [])
          .map((e) => FieldMediaRecord.fromJson(e))
          .toList(),
    );
  }
}

