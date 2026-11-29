<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_submissions', function (Blueprint $table) {
            $table->date('request_delivery_date')->nullable()->after('notes');
            $table->string('client_po_number', 100)->nullable()->after('request_delivery_date');
        });

        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->string('client_po_number', 100)->nullable()->after('request_delivery_date');
        });
    }

    public function down(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->dropColumn('client_po_number');
        });

        Schema::table('client_submissions', function (Blueprint $table) {
            $table->dropColumn(['request_delivery_date', 'client_po_number']);
        });
    }
};
